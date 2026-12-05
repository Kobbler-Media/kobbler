//! A value whose drop runs on the blocking pool.
//!
//! For types whose `Drop` joins threads or does I/O: dropped on a runtime worker, they stall
//! every task queued behind it. `kob_ffmpeg`'s `TranscodeSession` joins its overlay
//! re-encode threads, each of which may be mid-read on the NAS.

use std::ops::{Deref, DerefMut};

pub struct BlockingDrop<T: Send + 'static>(Option<T>);

impl<T: Send + 'static> BlockingDrop<T> {
    pub fn new(value: T) -> Self {
        Self(Some(value))
    }
}

impl<T: Send + 'static> Deref for BlockingDrop<T> {
    type Target = T;

    fn deref(&self) -> &T {
        self.0.as_ref().expect("value present until drop")
    }
}

impl<T: Send + 'static> DerefMut for BlockingDrop<T> {
    fn deref_mut(&mut self) -> &mut T {
        self.0.as_mut().expect("value present until drop")
    }
}

impl<T: Send + 'static> Drop for BlockingDrop<T> {
    fn drop(&mut self) {
        let Some(value) = self.0.take() else { return };
        // Outside a runtime there is no worker to protect; `value` drops inline on return.
        if let Ok(handle) = tokio::runtime::Handle::try_current() {
            handle.spawn_blocking(move || drop(value));
        }
    }
}
