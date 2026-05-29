import { useState, useRef } from "react";
import { Upload, File, X } from "lucide-react";
import { cn } from "../ui/utils";
import { Button } from "../ui/button";

interface FileUploadZoneProps {
  label: string;
  accept: string;
  file: File | null;
  onFileChange: (file: File | null) => void;
  hint?: string;
}

export function FileUploadZone({
  label,
  accept,
  file,
  onFileChange,
  hint,
}: FileUploadZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(true);
  }

  function handleDragLeave(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragging(false);
    const droppedFile = e.dataTransfer.files[0];
    if (droppedFile) {
      onFileChange(droppedFile);
    }
  }

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      onFileChange(selectedFile);
    }
  }

  function handleRemove() {
    onFileChange(null);
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }

  if (file) {
    return (
      <div className="space-y-1.5">
        <p className="text-sm text-neutral-700">{label}</p>
        <div className="flex items-center gap-3 p-3 border border-neutral-200 rounded-lg bg-neutral-50">
          <File className="h-5 w-5 text-neutral-500 shrink-0" />
          <span className="text-sm text-neutral-700 truncate flex-1">
            {file.name}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleRemove}
            className="h-7 w-7 p-0 text-neutral-500 hover:text-neutral-700"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <p className="text-sm text-neutral-700">{label}</p>
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
        className={cn(
          "flex flex-col items-center justify-center p-6 border border-dashed rounded-lg cursor-pointer transition-colors",
          isDragging
            ? "border-neutral-400 bg-neutral-100"
            : "border-neutral-300 hover:border-neutral-400 hover:bg-neutral-50"
        )}
      >
        <Upload className="h-6 w-6 text-neutral-400 mb-2" />
        <p className="text-sm text-neutral-600">
          Drop file here or <span className="text-neutral-900 font-medium">browse</span>
        </p>
        {hint && (
          <p className="text-xs text-neutral-400 mt-1">{hint}</p>
        )}
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          onChange={handleFileSelect}
          className="hidden"
        />
      </div>
    </div>
  );
}
