//! Single frames from across a source that may be a URL: one open, then a seek and one
//! keyframe for each, so a sample costs the network a keyframe and not the seconds
//! of video between it and the moment asked for.

use image::GrayImage;
use kob_ffmpeg::codec::decoder::{DecodeResult, Decoder};
use kob_ffmpeg::ffi;
use kob_ffmpeg::format::input::{InputContext, MediaType};
use kob_ffmpeg::frame::Frame;
use kob_ffmpeg::packet::Packet;
use kob_ffmpeg::scale::Scaler;
use std::path::Path;
use std::time::Duration;

/// A seek that finds no keyframe in this much video has landed somewhere broken.
const PACKETS_SEARCHED: usize = 2000;

pub struct KeyframeReader {
    input: InputContext,
    decoder: Decoder,
    video: u32,
    origin_secs: f64,
    width: i32,
}

impl KeyframeReader {
    /// `read_timeout` ends a stalled read of a URL, which nothing else can: it blocks its thread.
    pub fn open(source: &str, width: i32, read_timeout: Duration) -> kob_ffmpeg::Result<Self> {
        let mut input = if source.contains("://") {
            let rw_timeout = read_timeout.as_micros().to_string();
            InputContext::open_with_options(source, &[("rw_timeout", rw_timeout.as_str())])?
        } else {
            // A path may name one playlist of a disc, which only the path opener reads.
            InputContext::open_path(Path::new(source))?
        };
        input.find_stream_info()?;
        let missing = || kob_ffmpeg::FfmpegError::new(ffi::AVERROR_STREAM_NOT_FOUND, "no video");
        let video = input
            .find_best_stream(MediaType::Video)
            .ok_or_else(missing)?;
        input.discard_all_except(&[video]);
        let mut decoder = input
            .stream(video)
            .ok_or_else(missing)?
            .decoder_with_threads(1)?;
        decoder.set_skip_loop_filter(ffi::AVDISCARD_ALL);
        let origin_secs = input.start_time_us().unwrap_or(0) as f64 / ffi::AV_TIME_BASE as f64;
        Ok(Self {
            input,
            decoder,
            video,
            origin_secs,
            width,
        })
    }

    /// The last keyframe before `at`, scaled to the reader's width. `None` when there is none to decode.
    pub fn at(&mut self, at: f64) -> kob_ffmpeg::Result<Option<GrayImage>> {
        let target = ((self.origin_secs + at) * ffi::AV_TIME_BASE as f64) as i64;
        self.input
            .seek(-1, target, ffi::AVSEEK_FLAG_BACKWARD as i32)?;
        self.decoder.flush();
        let mut packet = Packet::new()?;
        for _ in 0..PACKETS_SEARCHED {
            if !self.input.read_packet(&mut packet)? {
                return Ok(None);
            }
            if packet.stream_index() == self.video as i32 && packet.is_keyframe() {
                self.decoder.send_packet(&packet)?;
                // Nothing follows, so the decoder gives the frame up instead of waiting to reorder it.
                self.decoder.send_eof()?;
                let mut frame = Frame::new()?;
                return match self.decoder.receive_frame(&mut frame)? {
                    DecodeResult::Frame => self.scaled(&frame),
                    _ => Ok(None),
                };
            }
        }
        Ok(None)
    }

    fn scaled(&self, frame: &Frame) -> kob_ffmpeg::Result<Option<GrayImage>> {
        let height = (self.width * frame.height() / frame.width().max(1)).max(1);
        // RGB, whose black is 0: grey keeps the video's, where black is 16.
        let scaler = Scaler::bilinear(
            frame.width(),
            frame.height(),
            frame.format() as ffi::AVPixelFormat,
            self.width,
            height,
            ffi::AV_PIX_FMT_RGB24,
        )?;
        let (width, height) = (self.width as u32, height as u32);
        let mut rgb = image::RgbImage::new(width, height);
        let src: [*const u8; 4] =
            std::array::from_fn(|i| frame.data_ptr(i).unwrap_or(std::ptr::null()));
        let strides: [i32; 4] = std::array::from_fn(|i| frame.linesize(i));
        let none = std::ptr::null_mut();
        scaler.scale(
            &src,
            &strides,
            0,
            frame.height(),
            &[rgb.as_mut_ptr(), none, none, none],
            &[width as i32 * 3, 0, 0, 0],
        );
        Ok(Some(image::DynamicImage::ImageRgb8(rgb).to_luma8()))
    }
}
