//! Read-only UDF (2.50, as Blu-ray masters it) over an image file: enough to list
//! `BDMV/` and read its small control files without mounting the disc.

use std::fs::File;
use std::os::unix::fs::FileExt;
use std::path::Path;

const SECTOR: u64 = 2048;

#[derive(Debug, thiserror::Error)]
pub enum UdfError {
    #[error("I/O reading the image: {0}")]
    Io(#[from] std::io::Error),
    #[error("not a UDF image: {0}")]
    Format(&'static str),
    #[error("no such path in the image: {0}")]
    NotFound(String),
}

type Result<T> = std::result::Result<T, UdfError>;

#[derive(Debug, Clone)]
pub struct Entry {
    pub name: String,
    pub size: u64,
    icb: LongAd,
}

#[derive(Debug, Clone, Copy)]
struct LongAd {
    block: u32,
    partition: u16,
}

#[derive(Debug, Clone, Copy)]
struct Extent {
    len: u32,
    block: u32,
    recorded: bool,
}

#[derive(Debug)]
enum PartitionMap {
    Physical {
        start: u32,
    },
    /// Blocks are found through the metadata file's extents in the physical partition.
    Metadata {
        start: u32,
        extents: Vec<Extent>,
    },
}

pub struct UdfImage {
    file: File,
    maps: Vec<PartitionMap>,
    root: LongAd,
}

struct Node {
    is_dir: bool,
    size: u64,
    data: NodeData,
}

enum NodeData {
    Embedded(Vec<u8>),
    Extents {
        partition: u16,
        extents: Vec<Extent>,
    },
}

fn u16le(b: &[u8], at: usize) -> u16 {
    u16::from_le_bytes([b[at], b[at + 1]])
}

fn u32le(b: &[u8], at: usize) -> u32 {
    u32::from_le_bytes(b[at..at + 4].try_into().unwrap_or_default())
}

fn u64le(b: &[u8], at: usize) -> u64 {
    u64::from_le_bytes(b[at..at + 8].try_into().unwrap_or_default())
}

fn tag_id(b: &[u8]) -> u16 {
    u16le(b, 0)
}

fn long_ad(b: &[u8], at: usize) -> LongAd {
    LongAd {
        block: u32le(b, at + 4),
        partition: u16le(b, at + 8),
    }
}

fn extent(len_and_type: u32, block: u32) -> Extent {
    Extent {
        len: len_and_type & 0x3FFF_FFFF,
        block,
        recorded: len_and_type >> 30 == 0,
    }
}

fn dstring(b: &[u8]) -> String {
    match b.first() {
        Some(8) => b[1..].iter().map(|&c| c as char).collect(),
        Some(16) => char::decode_utf16(
            b[1..]
                .as_chunks::<2>()
                .0
                .iter()
                .map(|c| u16::from_be_bytes(*c)),
        )
        .map(|c| c.unwrap_or(char::REPLACEMENT_CHARACTER))
        .collect(),
        _ => String::new(),
    }
}

impl UdfImage {
    pub fn open(path: &Path) -> Result<Self> {
        let file = File::open(path)?;
        let mut image = Self {
            file,
            maps: Vec::new(),
            root: LongAd {
                block: 0,
                partition: 0,
            },
        };
        let avdp = image.sector(256)?;
        if tag_id(&avdp) != 2 {
            return Err(UdfError::Format(
                "no anchor volume descriptor at sector 256",
            ));
        }
        let (vds_len, vds_at) = (u32le(&avdp, 16), u32le(&avdp, 20));
        let mut partitions = Vec::new();
        let mut lvd = None;
        for i in 0..u64::from(vds_len) / SECTOR {
            let d = image.sector(u64::from(vds_at) + i)?;
            match tag_id(&d) {
                5 => partitions.push((u16le(&d, 22), u32le(&d, 188))),
                6 => lvd = Some(d),
                8 => break,
                _ => {}
            }
        }
        let lvd = lvd.ok_or(UdfError::Format("no logical volume descriptor"))?;
        if u32le(&lvd, 212) != SECTOR as u32 {
            return Err(UdfError::Format("logical block size is not 2048"));
        }
        let fsd_at = long_ad(&lvd, 248);
        let start_of = |number: u16| {
            partitions
                .iter()
                .find(|(n, _)| *n == number)
                .map(|(_, start)| *start)
                .ok_or(UdfError::Format("partition map names a missing partition"))
        };
        let map_count = u32le(&lvd, 268) as usize;
        let mut at = 440;
        let mut metadata_files = Vec::new();
        for _ in 0..map_count {
            let (kind, len) = (lvd[at], lvd[at + 1] as usize);
            match kind {
                1 => image.maps.push(PartitionMap::Physical {
                    start: start_of(u16le(&lvd, at + 4))?,
                }),
                2 if lvd[at + 5..at + 28].starts_with(b"*UDF Metadata Partition") => {
                    let start = start_of(u16le(&lvd, at + 38))?;
                    metadata_files.push((image.maps.len(), start, u32le(&lvd, at + 40)));
                    image.maps.push(PartitionMap::Metadata {
                        start,
                        extents: Vec::new(),
                    });
                }
                _ => return Err(UdfError::Format("unsupported partition map")),
            }
            at += len;
        }
        for (index, start, file_block) in metadata_files {
            let entry = image.sector(u64::from(start) + u64::from(file_block))?;
            let NodeData::Extents { extents, .. } = image.parse_entry(&entry, 0)?.data else {
                return Err(UdfError::Format("embedded metadata file"));
            };
            image.maps[index] = PartitionMap::Metadata { start, extents };
        }
        let fsd = image.block(fsd_at.partition, fsd_at.block)?;
        if tag_id(&fsd) != 256 {
            return Err(UdfError::Format("no file set descriptor"));
        }
        image.root = long_ad(&fsd, 400);
        Ok(image)
    }

    pub fn list(&self, dir: &str) -> Result<Vec<Entry>> {
        let node = self.resolve(dir)?;
        if !node.is_dir {
            return Err(UdfError::NotFound(dir.to_string()));
        }
        self.dir_entries(&node)
    }

    pub fn read(&self, path: &str) -> Result<Vec<u8>> {
        let node = self.resolve(path)?;
        if node.is_dir {
            return Err(UdfError::NotFound(path.to_string()));
        }
        self.contents(&node)
    }

    pub fn read_prefix(&self, path: &str, len: usize) -> Result<Vec<u8>> {
        let node = self.resolve(path)?;
        let want = len.min(node.size as usize);
        match &node.data {
            NodeData::Embedded(data) => Ok(data[..want.min(data.len())].to_vec()),
            NodeData::Extents { partition, extents } => {
                let first = extents
                    .first()
                    .ok_or(UdfError::Format("file without extents"))?;
                let mut buf = vec![0; want.min(first.len as usize)];
                self.file
                    .read_exact_at(&mut buf, self.sector_of(*partition, first.block)? * SECTOR)?;
                Ok(buf)
            }
        }
    }

    fn resolve(&self, path: &str) -> Result<Node> {
        let mut node = self.node(self.root)?;
        for part in path.split('/').filter(|p| !p.is_empty()) {
            let entry = self
                .dir_entries(&node)?
                .into_iter()
                .find(|e| e.name.eq_ignore_ascii_case(part))
                .ok_or_else(|| UdfError::NotFound(path.to_string()))?;
            node = self.node(entry.icb)?;
        }
        Ok(node)
    }

    fn dir_entries(&self, dir: &Node) -> Result<Vec<Entry>> {
        let data = self.contents(dir)?;
        let mut entries = Vec::new();
        let mut at = 0;
        while at + 38 <= data.len() {
            if tag_id(&data[at..]) != 257 {
                return Err(UdfError::Format("bad file identifier descriptor"));
            }
            let characteristics = data[at + 18];
            let name_len = data[at + 19] as usize;
            let icb = long_ad(&data, at + 20);
            let impl_len = u16le(&data, at + 36) as usize;
            let name_at = at + 38 + impl_len;
            at += (38 + impl_len + name_len + 3) & !3;
            let (deleted, parent) = (characteristics & 4 != 0, characteristics & 8 != 0);
            if deleted || parent || name_at + name_len > data.len() {
                continue;
            }
            let node = self.node(icb)?;
            entries.push(Entry {
                name: dstring(&data[name_at..name_at + name_len]),
                size: node.size,
                icb,
            });
        }
        Ok(entries)
    }

    fn node(&self, icb: LongAd) -> Result<Node> {
        let entry = self.block(icb.partition, icb.block)?;
        self.parse_entry(&entry, icb.partition)
    }

    fn parse_entry(&self, b: &[u8], partition: u16) -> Result<Node> {
        let (ea_len_at, header) = match tag_id(b) {
            261 => (168, 176),
            266 => (208, 216),
            _ => return Err(UdfError::Format("bad file entry")),
        };
        let size = u64le(b, 56);
        let ad_start = header + u32le(b, ea_len_at) as usize;
        let ad_len = u32le(b, ea_len_at + 4) as usize;
        let ads = b
            .get(ad_start..ad_start + ad_len)
            .ok_or(UdfError::Format("file entry overruns its block"))?;
        let is_dir = b[27] == 4;
        let data = match u16le(b, 34) & 7 {
            0 => NodeData::Extents {
                partition,
                extents: self.short_ads(ads, partition)?,
            },
            1 => {
                let mut extents = Vec::new();
                let mut part = partition;
                for ad in ads.as_chunks::<16>().0 {
                    let raw = u32le(ad, 0);
                    if raw & 0x3FFF_FFFF == 0 {
                        break;
                    }
                    let la = long_ad(ad, 0);
                    part = la.partition;
                    extents.push(extent(raw, la.block));
                }
                NodeData::Extents {
                    partition: part,
                    extents,
                }
            }
            3 => NodeData::Embedded(ads.to_vec()),
            _ => return Err(UdfError::Format("unsupported allocation descriptor type")),
        };
        Ok(Node { is_dir, size, data })
    }

    fn short_ads(&self, ads: &[u8], partition: u16) -> Result<Vec<Extent>> {
        let mut extents = Vec::new();
        for ad in ads.as_chunks::<8>().0 {
            let raw = u32le(ad, 0);
            if raw & 0x3FFF_FFFF == 0 {
                break;
            }
            if raw >> 30 == 3 {
                let next = self.block(partition, u32le(ad, 4))?;
                let len = u32le(&next, 20) as usize;
                let more = next
                    .get(24..24 + len)
                    .ok_or(UdfError::Format("bad allocation extent"))?;
                extents.extend(self.short_ads(more, partition)?);
                break;
            }
            extents.push(extent(raw, u32le(ad, 4)));
        }
        Ok(extents)
    }

    fn contents(&self, node: &Node) -> Result<Vec<u8>> {
        let (partition, extents) = match &node.data {
            NodeData::Embedded(data) => {
                return Ok(data[..data.len().min(node.size as usize)].to_vec());
            }
            NodeData::Extents { partition, extents } => (*partition, extents),
        };
        let mut out = Vec::with_capacity(node.size as usize);
        for e in extents {
            let want = (e.len as usize).min(node.size as usize - out.len());
            if !e.recorded {
                out.resize(out.len() + want, 0);
                continue;
            }
            let mut buf = vec![0; want];
            self.file
                .read_exact_at(&mut buf, self.sector_of(partition, e.block)? * SECTOR)?;
            out.extend_from_slice(&buf);
            if out.len() as u64 >= node.size {
                break;
            }
        }
        Ok(out)
    }

    fn sector_of(&self, partition: u16, block: u32) -> Result<u64> {
        match self
            .maps
            .get(partition as usize)
            .ok_or(UdfError::Format("unknown partition"))?
        {
            PartitionMap::Physical { start } => Ok(u64::from(*start) + u64::from(block)),
            PartitionMap::Metadata { start, extents } => {
                let mut skip = u64::from(block);
                for e in extents {
                    let blocks = u64::from(e.len).div_ceil(SECTOR);
                    if skip < blocks {
                        return Ok(u64::from(*start) + u64::from(e.block) + skip);
                    }
                    skip -= blocks;
                }
                Err(UdfError::Format("block past the metadata file"))
            }
        }
    }

    fn block(&self, partition: u16, block: u32) -> Result<Vec<u8>> {
        self.sector(self.sector_of(partition, block)?)
    }

    fn sector(&self, n: u64) -> Result<Vec<u8>> {
        let mut buf = vec![0; SECTOR as usize];
        self.file.read_exact_at(&mut buf, n * SECTOR)?;
        Ok(buf)
    }
}
