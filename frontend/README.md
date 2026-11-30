# EYE investigation workspace

Start the API and database using the [project setup guide](../README.md).
Run the following commands in this directory.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. The dashboard starts a domain investigation. In Cases, create a case, edit its details, add a note or capture a public URL. Download stored artifacts or verify their hashes from the evidence list. Download case metadata and evidence provenance using the JSON report button.

The default API address is http://127.0.0.1:8000. To use the Compose backend, set `NEXT_PUBLIC_EYE_API_URL=http://127.0.0.1:8787` in `.env.local` before starting or building the frontend.

Run `npm run lint`, `npm test` and `npm run build` to check changes.
