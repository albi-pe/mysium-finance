import { Uploader } from "./uploader";

export const metadata = { title: "Upload" };

export default function Upload() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Upload</h1>
      <p className="text-muted-foreground">PostFinance PDFs, a ZIP export, or a photo of a receipt. Files already uploaded are skipped.</p>
      <Uploader />
    </div>
  );
}
