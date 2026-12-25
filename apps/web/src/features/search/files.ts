const files = new Map<string, File>();

export function rememberFile(file: File) {
  const token = crypto.randomUUID().slice(0, 8);
  files.set(token, file);
  return token;
}

export const getFile = (token: string) => files.get(token);
