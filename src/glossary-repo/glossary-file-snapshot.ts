import type { BigIntStats } from "node:fs";

export type GlossaryFileMetadata = Readonly<{
  changedNanoseconds: bigint;
  device: bigint;
  inode: bigint;
  links: bigint;
  mode: bigint;
  modifiedNanoseconds: bigint;
  size: bigint;
}>;

export type GlossaryFileSnapshot = Readonly<{
  bytes: Buffer;
  metadata: GlossaryFileMetadata;
  source: string;
}>;

export const toMetadata = (stats: BigIntStats): GlossaryFileMetadata => ({
  changedNanoseconds: stats.ctimeNs,
  device: stats.dev,
  inode: stats.ino,
  links: stats.nlink,
  mode: stats.mode,
  modifiedNanoseconds: stats.mtimeNs,
  size: stats.size,
});

export const metadataMatches = (left: GlossaryFileMetadata, right: GlossaryFileMetadata): boolean =>
  left.changedNanoseconds === right.changedNanoseconds &&
  left.device === right.device &&
  left.inode === right.inode &&
  left.links === right.links &&
  left.mode === right.mode &&
  left.modifiedNanoseconds === right.modifiedNanoseconds &&
  left.size === right.size;

export const snapshotMatches = (left: GlossaryFileSnapshot, right: GlossaryFileSnapshot): boolean =>
  metadataMatches(left.metadata, right.metadata) && left.bytes.equals(right.bytes);
