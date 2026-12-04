use std::io;
use std::os::windows::io::{FromRawHandle, OwnedHandle};
use std::ptr::null;
use windows_sys::Win32::Foundation::{ERROR_ACCESS_DENIED, ERROR_PIPE_BUSY, INVALID_HANDLE_VALUE};
use windows_sys::Win32::Storage::FileSystem::{FILE_FLAG_FIRST_PIPE_INSTANCE, PIPE_ACCESS_DUPLEX};
use windows_sys::Win32::System::Pipes::{
    CreateNamedPipeW, PIPE_REJECT_REMOTE_CLIENTS, PIPE_TYPE_BYTE, PIPE_UNLIMITED_INSTANCES,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    MB_ICONERROR, MB_ICONINFORMATION, MB_OK, MessageBoxW,
};

// 与 Electron 共用同一名称。此管道只用来占有名称，不传送消息。
const INSTANCE_PIPE: &str = r"\\.\pipe\io.github.huajitongxue.conwaylife.single-instance";

pub(super) fn claim() -> io::Result<OwnedHandle> {
    let name = wide(INSTANCE_PIPE);
    // 路径以 NUL 结尾，空的安全属性使用 Windows 默认权限且不继承句柄。
    let handle = unsafe {
        CreateNamedPipeW(
            name.as_ptr(),
            PIPE_ACCESS_DUPLEX | FILE_FLAG_FIRST_PIPE_INSTANCE,
            PIPE_TYPE_BYTE | PIPE_REJECT_REMOTE_CLIENTS,
            PIPE_UNLIMITED_INSTANCES,
            0,
            0,
            0,
            null(),
        )
    };
    if handle == INVALID_HANDLE_VALUE {
        return Err(io::Error::last_os_error());
    }
    // 唯一的所有者持有句柄，直到游戏退出。
    Ok(unsafe { OwnedHandle::from_raw_handle(handle) })
}

pub(super) fn show_startup_message(error: &io::Error) {
    let (title, message, icon) = match error.raw_os_error().map(|code| code as u32) {
        Some(ERROR_ACCESS_DENIED | ERROR_PIPE_BUSY) => (
            "康威生命游戏已在运行",
            "请使用已经打开的游戏窗口。".to_owned(),
            MB_ICONINFORMATION,
        ),
        _ => (
            "康威生命游戏启动失败",
            format!("无法检查是否已有游戏在运行：{error}"),
            MB_ICONERROR,
        ),
    };
    let title = wide(title);
    let message = wide(&message);
    // 游戏窗口尚未创建，使用无父窗口的原生提示。
    unsafe { MessageBoxW(std::ptr::null_mut(), message.as_ptr(), title.as_ptr(), MB_OK | icon) };
}

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}
