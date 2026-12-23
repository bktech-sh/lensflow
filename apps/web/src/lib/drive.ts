// Pilih foto dari Google Drive lewat Picker. Logika membaca folder ada di @memora/shared karena dipakai juga oleh API.
// Token Google hanya hidup di memori halaman dan dikirim ke API sekali, saat membuat galeri.

export const DRIVE_SCOPES = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.item.readonly'
export { describeExpansion, DriveError, expandSelection, isImageFile, MAX_DEPTH, MAX_PHOTOS, type Expansion, type PickedDoc } from '@memora/shared'
