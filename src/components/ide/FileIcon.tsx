import { Atom, BracketsCurly, Code, Hash, ImageSquare, PaintBrush } from "@phosphor-icons/react";
import type { FileType } from "../../types/workspace";

const fileGlyphs: Record<FileType | "other", { glyph: typeof Atom; color: string }> = {
  tsx: { glyph: Atom, color: "#66b4f2" },
  css: { glyph: PaintBrush, color: "#59c8b4" },
  html: { glyph: Code, color: "#ef9679" },
  json: { glyph: BracketsCurly, color: "#e2c079" },
  asset: { glyph: ImageSquare, color: "#58d6a6" },
  other: { glyph: Hash, color: "#9d9cc4" },
};

export function FileIcon({ type }: { type: FileType }) {
  const { glyph: Glyph, color } = fileGlyphs[type] ?? fileGlyphs.other;
  return <Glyph size={12} weight="fill" color={color} className="shrink-0" aria-hidden="true" />;
}
