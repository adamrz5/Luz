pub mod cloud;
pub mod controller;
pub mod miio;
mod model;
mod storage;
pub use model::*;
pub use storage::*;
pub type Result<T> = std::result::Result<T, String>;
