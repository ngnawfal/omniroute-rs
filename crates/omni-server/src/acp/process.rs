// Process-tree termination helpers for ACP agents: agents spawn their own
// children, so killing the direct child alone leaks grandchildren.

#[cfg(windows)]
pub fn kill_tree(pid: u32) -> std::io::Result<()> {
    std::process::Command::new("taskkill")
        .args(["/PID", &pid.to_string(), "/T", "/F"])
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map(|_| ())
}

#[cfg(windows)]
pub fn kill_tree_force(pid: u32) -> std::io::Result<()> {
    kill_tree(pid)
}

#[cfg(unix)]
pub fn kill_tree(pid: u32) -> std::io::Result<()> {
    // Negative pid signals the whole process group (spawned with setpgid).
    unsafe {
        libc_kill(-(pid as i32), 15);
    }
    Ok(())
}

#[cfg(unix)]
pub fn kill_tree_force(pid: u32) -> std::io::Result<()> {
    unsafe {
        libc_kill(-(pid as i32), 9);
    }
    Ok(())
}

#[cfg(unix)]
unsafe fn libc_kill(pid: i32, sig: i32) {
    extern "C" {
        fn kill(pid: i32, sig: i32) -> i32;
    }
    let _ = kill(pid, sig);
}
