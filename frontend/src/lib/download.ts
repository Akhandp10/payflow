import { ApiError } from '@/api/client';

/** Fetches first and saves afterwards, so an error is shown on the page and not saved as a file. */
export async function download(path: string, fileName: string): Promise<void> {
  const response = await fetch(path).catch(() => {
    throw new ApiError(0, 'Could not reach PayFlow. Check your connection and try again.');
  });
  if (!response.ok) {
    const problem = (await response.json().catch(() => ({}))) as { detail?: string };
    throw new ApiError(response.status, problem.detail ?? 'The file could not be created. Please try again.');
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}
