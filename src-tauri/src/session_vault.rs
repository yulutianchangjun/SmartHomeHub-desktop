//! Windows DPAPI protected session envelope for the desktop app.
//!
//! The access token never touches WebView storage: the frontend sends it to
//! these commands, the Rust side encrypts it with the current Windows user's
//! DPAPI key and stores the ciphertext under the app's data directory.

use std::fs;
use std::io;
use std::path::PathBuf;
use tauri::Manager;

const SESSION_FILE: &str = "session.bin";

fn vault_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("无法定位应用数据目录: {error}"))?
        .join("vault");
    fs::create_dir_all(&dir).map_err(|error| format!("无法创建会话目录: {error}"))?;
    Ok(dir)
}

fn session_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(vault_dir(app)?.join(SESSION_FILE))
}

#[tauri::command]
pub fn save_session(app: tauri::AppHandle, payload: String) -> Result<(), String> {
    if payload.is_empty() {
        return Err("会话内容为空".into());
    }
    let path = session_path(&app)?;
    let encrypted = protect::protect(payload.as_bytes()).map_err(|error| {
        format!("无法加密会话: {error}")
    })?;
    let temp = path.with_extension("bin.tmp");
    fs::write(&temp, encrypted).map_err(|error| format!("无法写入会话: {error}"))?;
    // MoveFileExW (used by std::fs::rename) replaces an existing file on
    // Windows, so a fresh login can rotate a previous token atomically.
    fs::rename(&temp, &path).map_err(|error| {
        let _ = fs::remove_file(&temp);
        format!("无法保存会话: {error}")
    })?;
    Ok(())
}

#[tauri::command]
pub fn load_session(app: tauri::AppHandle) -> Result<Option<String>, String> {
    let path = session_path(&app)?;
    let encrypted = match fs::read(&path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(format!("无法读取会话: {error}")),
    };
    let plain = protect::unprotect(&encrypted).map_err(|error| {
        // A stale blob encrypted by another Windows user is not useful. Drop
        // it so the next launch falls back to the login screen cleanly.
        let _ = fs::remove_file(&path);
        format!("无法解密会话: {error}")
    })?;
    let text = String::from_utf8(plain).map_err(|_| "会话内容不是合法的 UTF-8".to_string())?;
    Ok(Some(text))
}

#[tauri::command]
pub fn clear_session(app: tauri::AppHandle) -> Result<(), String> {
    let path = session_path(&app)?;
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("无法清除会话: {error}")),
    }
}

#[cfg(target_os = "windows")]
mod protect {
    use std::ffi::c_void;
    use std::ptr;

    #[repr(C)]
    struct DataBlob {
        cb_data: u32,
        pb_data: *mut u8,
    }

    #[link(name = "crypt32")]
    unsafe extern "system" {
        fn CryptProtectData(
            p_data_in: *const DataBlob,
            sz_data_descr: *const u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *mut c_void,
            p_prompt_struct: *mut c_void,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;

        fn CryptUnprotectData(
            p_data_in: *const DataBlob,
            ppsz_data_descr: *mut *mut u16,
            p_optional_entropy: *const DataBlob,
            pv_reserved: *mut c_void,
            p_prompt_struct: *mut c_void,
            dw_flags: u32,
            p_data_out: *mut DataBlob,
        ) -> i32;
    }

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn LocalFree(h_mem: *mut c_void) -> *mut c_void;
    }

    const CRYPTPROTECT_UI_FORBIDDEN: u32 = 0x1;
    const ENTROPY: &[u8] = b"SmartHomeHub.Desktop.Session.v1";

    fn last_error(prefix: &str) -> String {
        format!("{prefix}: {}", std::io::Error::last_os_error())
    }

    pub fn protect(input: &[u8]) -> Result<Vec<u8>, String> {
        if input.is_empty() {
            return Err("empty payload".into());
        }
        let mut input_bytes = input.to_vec();
        let mut entropy = ENTROPY.to_vec();
        let input_blob = DataBlob {
            cb_data: u32::try_from(input_bytes.len()).map_err(|_| "payload too large")?,
            pb_data: input_bytes.as_mut_ptr(),
        };
        let entropy_blob = DataBlob {
            cb_data: entropy.len() as u32,
            pb_data: entropy.as_mut_ptr(),
        };
        let mut out = DataBlob {
            cb_data: 0,
            pb_data: ptr::null_mut(),
        };
        let ok = unsafe {
            CryptProtectData(
                &input_blob,
                ptr::null(),
                &entropy_blob,
                ptr::null_mut(),
                ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        };
        if ok == 0 {
            return Err(last_error("CryptProtectData"));
        }
        let result = unsafe { copy_and_free(&out) };
        Ok(result)
    }

    pub fn unprotect(input: &[u8]) -> Result<Vec<u8>, String> {
        if input.is_empty() {
            return Err("empty ciphertext".into());
        }
        let mut input_bytes = input.to_vec();
        let mut entropy = ENTROPY.to_vec();
        let input_blob = DataBlob {
            cb_data: u32::try_from(input_bytes.len()).map_err(|_| "ciphertext too large")?,
            pb_data: input_bytes.as_mut_ptr(),
        };
        let entropy_blob = DataBlob {
            cb_data: entropy.len() as u32,
            pb_data: entropy.as_mut_ptr(),
        };
        let mut out = DataBlob {
            cb_data: 0,
            pb_data: ptr::null_mut(),
        };
        let ok = unsafe {
            CryptUnprotectData(
                &input_blob,
                ptr::null_mut(),
                &entropy_blob,
                ptr::null_mut(),
                ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        };
        if ok == 0 {
            return Err(last_error("CryptUnprotectData"));
        }
        let result = unsafe { copy_and_free(&out) };
        Ok(result)
    }

    unsafe fn copy_and_free(blob: &DataBlob) -> Vec<u8> {
        let bytes = if blob.cb_data == 0 || blob.pb_data.is_null() {
            Vec::new()
        } else {
            unsafe { std::slice::from_raw_parts(blob.pb_data, blob.cb_data as usize).to_vec() }
        };
        if !blob.pb_data.is_null() {
            unsafe {
                LocalFree(blob.pb_data as *mut c_void);
            }
        }
        bytes
    }

    #[cfg(test)]
    mod tests {
        use super::*;

        #[test]
        fn dpapi_round_trip_and_ciphertext_does_not_leak_plaintext() {
            let plain = "{\"token\":\"test-token-12345\",\"serverUrl\":\"http://127.0.0.1:8080\"}";
            let encrypted = protect(plain.as_bytes()).expect("DPAPI protect");
            assert_ne!(encrypted, plain.as_bytes());
            assert!(!encrypted.windows(8).any(|window| window == b"test-tok"));
            let restored =
                String::from_utf8(unprotect(&encrypted).expect("DPAPI unprotect")).unwrap();
            assert_eq!(plain, restored);
        }

        #[test]
        fn tampered_ciphertext_is_rejected() {
            let mut encrypted = protect(b"hello").unwrap();
            if let Some(last) = encrypted.last_mut() {
                *last ^= 0xff;
            }
            assert!(unprotect(&encrypted).is_err());
        }
    }
}

#[cfg(not(target_os = "windows"))]
mod protect {
    pub fn protect(_input: &[u8]) -> Result<Vec<u8>, String> {
        Err("session encryption is only available on Windows".into())
    }

    pub fn unprotect(_input: &[u8]) -> Result<Vec<u8>, String> {
        Err("session encryption is only available on Windows".into())
    }
}
