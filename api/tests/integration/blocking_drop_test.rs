//! A `BlockingDrop` value must not drop on the runtime thread: a transcode session's drop
//! joins threads that may be mid-read on the NAS.

use std::sync::{Arc, Mutex};
use std::thread::ThreadId;

use kobbler_core::blocking_drop::BlockingDrop;

struct RecordsDropThread(Arc<Mutex<Option<ThreadId>>>);

impl Drop for RecordsDropThread {
    fn drop(&mut self) {
        *self.0.lock().unwrap() = Some(std::thread::current().id());
    }
}

#[test]
fn drops_on_the_blocking_pool_not_the_runtime_thread() {
    let rt = tokio::runtime::Builder::new_current_thread()
        .max_blocking_threads(1)
        .build()
        .unwrap();
    let dropped_on = Arc::new(Mutex::new(None));
    let runtime_thread = std::thread::current().id();

    rt.block_on(async {
        drop(BlockingDrop::new(RecordsDropThread(dropped_on.clone())));
        // The pool runs its queue in order, so this follows the drop.
        tokio::task::spawn_blocking(|| ()).await.unwrap();
    });

    let dropped_on = dropped_on.lock().unwrap().expect("value was never dropped");
    assert_ne!(dropped_on, runtime_thread);
}

#[test]
fn drop_outside_a_runtime_is_inline() {
    let dropped_on = Arc::new(Mutex::new(None));
    drop(BlockingDrop::new(RecordsDropThread(dropped_on.clone())));
    assert_eq!(
        *dropped_on.lock().unwrap(),
        Some(std::thread::current().id())
    );
}

#[test]
fn derefs_to_the_value() {
    let mut v = BlockingDrop::new(vec![1, 2]);
    v.push(3);
    assert_eq!(v.len(), 3);
}
