# Private Knowledge Base Directory

Place your private `.pdf` documents in this folder (`server/private_kb/`).
This directory is strictly private on the backend and is never served to users.

To extract text, chunk, embed, and index all PDFs in this folder into MongoDB:

```powershell
npm --prefix server run ingest:kb
```
 