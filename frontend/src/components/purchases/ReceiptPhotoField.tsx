import { useState } from "react";
import { Camera } from "lucide-react";
import { shrinkImage } from "../../utils/imageUpload";

interface ReceiptPhotoFieldProps {
  /** Image data URL, or "" when there is none. */
  value: string;
  onChange: (image: string) => void;
}

export default function ReceiptPhotoField({ value, onChange }: ReceiptPhotoFieldProps) {
  const [error, setError] = useState<string | null>(null);

  async function handleSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    // Lets the same file be picked again after it was removed.
    e.target.value = "";
    if (!file) return;
    try {
      onChange(await shrinkImage(file));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gambar tidak bisa dibaca.");
    }
  }

  return (
    <div>
      <p className="mb-1.5 text-sm font-medium text-parang-text">Foto Nota (opsional)</p>
      {value && (
        <img
          src={value}
          alt="Foto nota"
          className="mb-2 max-h-72 rounded-md border border-parang-divider object-contain"
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex min-h-[48px] cursor-pointer items-center gap-2 rounded-md border border-parang-outline bg-white px-4 text-sm font-medium text-parang-text focus-within:ring-2 focus-within:ring-gray-900/10 hover:bg-gray-50">
          <Camera className="h-4 w-4" />
          {value ? "Ganti foto" : "Tambah foto"}
          <input type="file" accept="image/*" onChange={handleSelect} className="sr-only" />
        </label>
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="min-h-[48px] px-2 text-sm font-medium text-status-low hover:underline"
          >
            Hapus foto
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-xs text-status-low">{error}</p>}
    </div>
  );
}
