import { useRef, useState } from 'react';
import { uploadBookFileToCloud } from '@utils/books/cloudUploadClient';

async function post(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.book)
    throw new Error(data?.error?.message || data?.message || 'Request failed. Please try again.');
  return data.book;
}

export default function useDeviceTransfers(setFiles) {
  const [jobs, setJobs] = useState([]);
  const [busyId, setBusyId] = useState(null);
  const [notice, setNotice] = useState('');
  const [addError, setAddError] = useState(false);
  const [selectedFileIds, setSelectedFileIds] = useState(() => new Set());
  const lock = useRef(false);
  const link = async (file) => {
    if (file.bookId) return file.bookId;
    const book = await post('/api/admin/books/devices', { id: file.id });
    // Keep the new link even if uploading fails, so a retry never adds the book twice.
    setFiles((rows) => rows.map((f) => (f.id === file.id ? { ...f, bookId: book.id } : f)));
    return book.id;
  };
  async function addToLibrary(file) {
    if (lock.current) return;
    lock.current = true;
    setBusyId(file.id);
    setAddError(false);
    setNotice('');
    try {
      await link(file);
      setNotice('Added “' + (file.title || file.name) + '” to your library.');
    } catch (error) {
      setNotice(error.message);
      setAddError(true);
    } finally {
      lock.current = false;
      setBusyId(null);
    }
  }
  async function upload(targets, pickedFile) {
    if (!targets.length || lock.current) return;
    lock.current = true;
    setNotice('');
    setAddError(false);
    const queue = targets.map((f) => ({
      id: f.id,
      title: f.title || f.name,
      device: f.deviceLabel,
      state: 'queued',
      picked: !!pickedFile
    }));
    setJobs(queue);
    const update = (i, patch) =>
      setJobs((current) => current.map((job, index) => (index === i ? { ...job, ...patch } : job)));
    try {
      for (const [i, file] of targets.entries()) {
        setBusyId(file.id);
        update(i, { state: 'uploading' });
        try {
          if (pickedFile && (pickedFile.name !== file.name || (file.size && pickedFile.size !== file.size)))
            throw new Error('Choose the original file “' + file.name + '” with its saved size.');
          const bookId = await link(file);
          const book = pickedFile
            ? await uploadBookFileToCloud(bookId, pickedFile)
            : await post('/api/admin/books/cloud/upload-local', { bookId, filePath: file.path });
          if (!book) {
            update(i, { state: 'skipped' });
            continue;
          }
          setFiles((rows) =>
            rows.map((f) =>
              f.id === file.id || f.bookId === bookId
                ? { ...f, bookId, cloudKey: book.cloudKey, cloudFileName: book.cloudFileName }
                : f
            )
          );
          update(i, { state: 'uploaded' });
          setSelectedFileIds((current) => {
            const next = new Set(current);
            next.delete(file.id);
            return next;
          });
        } catch (error) {
          update(i, { state: 'failed', error: error.message });
        }
      }
    } finally {
      lock.current = false;
      setBusyId(null);
    }
  }
  const bulkUploading = jobs.some((j) => ['uploading', 'queued'].includes(j.state));
  return {
    jobs,
    setJobs,
    upload,
    busyId,
    bulkUploading,
    notice,
    setNotice,
    addError,
    setAddError,
    addToLibrary,
    selectedFileIds,
    setSelectedFileIds
  };
}
