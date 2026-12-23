/** Halaman yang dibuka klien: galeri, invoice, dan kebijakan privasi yang ditautkan dari sana. Selalu terang. */
export const isClientPage = (pathname: string) => /^\/(s|i)\/|^\/privacy\/?$/.test(pathname)
