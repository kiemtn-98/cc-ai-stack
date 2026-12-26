# Where uploaded and generated files live

Read this only when the PRD has files that users upload or the system produces. Static files shipped with the web app (`public/`, interface images) are part of the image and need no decision.

`data.storage: none` often is just the default `init` wrote before there was a PRD. When the PRD has files, say that the two disagree, compare the options and ask.

## Choose

| `data.storage` | When | What it costs |
|---|---|---|
| `local-volume` | `vps-compose`, `coolify` or `dokploy`, one server, files fit on its disk | The project backs them up itself; no second server can read them |
| `s3`, `r2`, `gcs` | Runs in a cloud, several API instances, many files, or a CDN | Paid by size and requests; downloads are billed differently (S3 and R2 for one), so check prices when deciding |
| `seaweedfs` | The data must stay on the user's own machines **and** an S3 API is needed | One more service to run, secure and back up |

Default recommendation: on `vps-compose`, `local-volume` for few files and a cloud S3 service for many; on `aws-ecs`, `s3`. A few very small files may stay in the database: keep `none` and give the reason in the ADR.

Say this to the user before they choose self-hosted storage: a store on the same VPS as the app is **no safer than the server's disk**. Losing the machine loses both.

- **`local-volume` needs a disk that outlives a deployment.** On `aws-ecs` (Fargate), `vercel`, `cloudflare` and similar targets, files are lost when the container or function is replaced. If the manifest has this combination, say so and propose `s3` before anything is approved. A network drive mounted by the user is the exception; record it in the ADR.
- **MinIO** is no longer maintained (repository archived). Do not propose it. A project that already uses it keeps running; raise it as a risk.
- Garage, RustFS and other stores: `other`, with `notes."data.storage"`.
- If `doctor` rejects `local-volume` or `seaweedfs`, the CLI is older than the plugin: write `other` with a note.

## Rules for the code

Put these in the ADR; they become acceptance criteria of the storage task.

- Business code calls one interface (`put`, `get`, `delete`, get a link). The database holds the key, original name, type, size and owner, never the bytes.
- The server generates a random key. A file name from the user is never part of a path.
- Size limits at the proxy **and** in the API. Check the type by the content, not by the extension or `Content-Type`.
- SVG and HTML uploaded by users can run scripts: never show them inline on the app's domain. Send them as downloads, with `X-Content-Type-Options: nosniff`.
- Private files go through the API's permission check or a link that expires soon. No public bucket.
- A volume must be writable by the container's user, which is not root.
- Delete files after a delay, not at once, so a restored database does not point at missing files.

## `seaweedfs` only

- Pin the image version.
- Set the S3 access key and secret. **Without them, anyone who reaches the port can read and write.**
- Publish no port. Its filer and master ports ask for no credential, so any container on the same network can read every file: give the store its own network, shared only with the API.
- A browser therefore cannot open a presigned link: the API streams private files to it.

## Backup (files on the project's own server, including `minio` or an `other` store there)

- Off the server, on a schedule, with a restore that has been tried.
- Dump the database **first**, copy the files **after**. A file newer than the database is only an orphan; the other way round, rows point at files that do not exist.
- The copy must not delete just because the source did, or a mistake cannot be undone.
- `seaweedfs`: copy the objects through its S3 API (for example `rclone copy`), or stop the service and copy its data directory. Do not rely on a copy of the data directory of a running server.
- The generated `scripts/backup.sh` dumps PostgreSQL only. **It does not back up files**: that is a backlog task of the project.
