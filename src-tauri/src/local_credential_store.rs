//! Device-local API keys. Portable backups copy the library database and managed assets only.
use super::{unavailable, CredentialVault, Result};
use rusqlite::{params, Connection, OpenFlags, OptionalExtension};
use std::{fs, io::ErrorKind, path::PathBuf};

pub(crate) struct LocalCredentialStore {
    directory: PathBuf,
}

impl LocalCredentialStore {
    pub(crate) fn new(directory: PathBuf) -> Self {
        Self { directory }
    }

    fn connection(&self, create: bool) -> Result<Option<Connection>> {
        if create {
            fs::create_dir_all(self.directory.parent().ok_or_else(unavailable)?)
                .map_err(|_| unavailable())?;
            match crate::storage::create_private_dir(&self.directory) {
                Ok(()) => {}
                Err(error) if error.kind() == ErrorKind::AlreadyExists => {}
                Err(_) => return Err(unavailable()),
            }
        }
        let directory = match fs::symlink_metadata(&self.directory) {
            Ok(metadata) if metadata.is_dir() => metadata,
            Err(error) if error.kind() == ErrorKind::NotFound && !create => return Ok(None),
            _ => return Err(unavailable()),
        };
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            if directory.permissions().mode() & 0o077 != 0 {
                fs::set_permissions(&self.directory, fs::Permissions::from_mode(0o700))
                    .map_err(|_| unavailable())?;
            }
        }
        #[cfg(not(unix))]
        let _ = directory;
        // Canonicalize the directory so a platform alias such as /var on macOS is supported.
        let path = self
            .directory
            .canonicalize()
            .map_err(|_| unavailable())?
            .join("credentials.sqlite3");
        if create {
            let mut options = fs::OpenOptions::new();
            options.write(true).create_new(true);
            #[cfg(unix)]
            {
                use std::os::unix::fs::OpenOptionsExt;
                options.mode(0o600);
            }
            match options.open(&path) {
                Ok(_) => {}
                Err(error) if error.kind() == ErrorKind::AlreadyExists => {}
                Err(_) => return Err(unavailable()),
            }
        }
        let metadata = match fs::symlink_metadata(&path) {
            Ok(metadata) if metadata.is_file() => metadata,
            Err(error) if error.kind() == ErrorKind::NotFound && !create => return Ok(None),
            _ => return Err(unavailable()),
        };
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            if metadata.permissions().mode() & 0o077 != 0 {
                fs::set_permissions(&path, fs::Permissions::from_mode(0o600))
                    .map_err(|_| unavailable())?;
            }
        }
        #[cfg(not(unix))]
        let _ = metadata;
        // Open without CREATE: SQLite and its rollback journal inherit the private file mode.
        let conn = Connection::open_with_flags(
            path,
            OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NOFOLLOW,
        )
        .map_err(|_| unavailable())?;
        conn.execute_batch(
            "PRAGMA secure_delete=ON;
             CREATE TABLE IF NOT EXISTS credentials (
                 reference TEXT PRIMARY KEY NOT NULL,
                 secret TEXT NOT NULL
             ) WITHOUT ROWID;",
        )
        .map_err(|_| unavailable())?;
        Ok(Some(conn))
    }
}

impl CredentialVault for LocalCredentialStore {
    fn private_directory(&self) -> Option<&std::path::Path> {
        Some(&self.directory)
    }

    fn get(&self, reference: &str) -> Result<Option<String>> {
        let Some(conn) = self.connection(false)? else {
            return Ok(None);
        };
        conn.query_row(
            "SELECT secret FROM credentials WHERE reference = ?1",
            [reference],
            |row| row.get(0),
        )
        .optional()
        .map_err(|_| unavailable())
    }

    fn set(&self, reference: &str, secret: &str) -> Result<()> {
        let conn = self.connection(true)?.ok_or_else(unavailable)?;
        conn.execute(
            "INSERT INTO credentials(reference, secret) VALUES(?1, ?2)
             ON CONFLICT(reference) DO UPDATE SET secret = excluded.secret",
            params![reference, secret],
        )
        .map_err(|_| unavailable())?;
        Ok(())
    }

    fn delete(&self, reference: &str) -> Result<()> {
        if let Some(conn) = self.connection(false)? {
            conn.execute("DELETE FROM credentials WHERE reference = ?1", [reference])
                .map_err(|_| unavailable())?;
        }
        Ok(())
    }
}
