import {
  db, storage,
  doc, getDoc, setDoc, updateDoc, collection, query, orderBy, limit,
  getDocs, deleteDoc, where, startAfter, getCountFromServer, onSnapshot,
  ref, listAll, getDownloadURL, deleteObject, getMetadata
} from './firebase';
import forge from 'node-forge';
import JSZip from 'jszip';
import { decompress } from 'lzma1';
import * as fzstd from 'fzstd';

// Helper: Eğer veri Zstandard (.zst) ile sıkıştırılmışsa aç
export const unpackZstdIfNecessary = (uint8Data) => {
  if (uint8Data && uint8Data.length >= 4) {
    const magic = uint8Data[0] | (uint8Data[1] << 8) | (uint8Data[2] << 16) | (uint8Data[3] << 24);
    // Zstandard magic number: 0xFD2FB528
    if ((magic >>> 0) === 0xFD2FB528) {
      try {
        return fzstd.decompress(uint8Data);
      } catch (err) {
        console.warn("Zstandard decompression error:", err);
      }
    }
  }
  return uint8Data;
};

// Helper to manually parse local file headers from a decrypted ZIP ArrayBuffer and extract target entry
const extractLZMAFileFromZip = (arrayBuffer, targetPath) => {
  try {
    const view = new DataView(arrayBuffer);
    const bytes = new Uint8Array(arrayBuffer);
    let offset = 0;
    
    const normalizedTarget = targetPath.replace(/\\/g, '/').toLowerCase();
    
    while (offset < arrayBuffer.byteLength - 30) {
      const signature = view.getUint32(offset, true);
      if (signature === 0x04034b50) { // Local file header signature
        const compressionMethod = view.getUint16(offset + 8, true);
        const compressedSize = view.getUint32(offset + 18, true);
        const uncompressedSize = view.getUint32(offset + 22, true);
        const fileNameLength = view.getUint16(offset + 26, true);
        const extraFieldLength = view.getUint16(offset + 28, true);
        
        const fileNameBytes = bytes.subarray(offset + 30, offset + 30 + fileNameLength);
        const fileName = new TextDecoder('utf-8').decode(fileNameBytes);
        const normalizedName = fileName.replace(/\\/g, '/').toLowerCase();
        
        const dataOffset = offset + 30 + fileNameLength + extraFieldLength;
        
        if (normalizedName === normalizedTarget || normalizedName.endsWith('/' + normalizedTarget) || normalizedTarget.endsWith('/' + normalizedName)) {
          const compressedData = bytes.subarray(dataOffset, dataOffset + compressedSize);
          return {
            compressionMethod,
            compressedData,
            uncompressedSize
          };
        }
        
        offset = dataOffset + compressedSize;
      } else if (signature === 0x02014b50) { // Central directory signature
        break;
      } else {
        offset++;
      }
    }
  } catch (e) {
    console.error("ZIP parsing error:", e);
  }
  return null;
};

export const preprocessZip = (arrayBuffer) => {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);
  const lzmaFiles = new Set();
  
  let offset = 0;
  while (offset < arrayBuffer.byteLength - 30) {
    const signature = view.getUint32(offset, true);
    
    if (signature === 0x04034b50) { // Local File Header
      if (offset + 30 > arrayBuffer.byteLength) break;
      const method = view.getUint16(offset + 8, true);
      const fileNameLength = view.getUint16(offset + 26, true);
      const extraFieldLength = view.getUint16(offset + 28, true);
      const compressedSize = view.getUint32(offset + 18, true);
      
      if (offset + 30 + fileNameLength <= arrayBuffer.byteLength) {
        const fileNameBytes = bytes.subarray(offset + 30, offset + 30 + fileNameLength);
        const fileName = new TextDecoder('utf-8').decode(fileNameBytes);
        
        if (method === 14) {
          bytes[offset + 8] = 0;
          bytes[offset + 9] = 0;
          lzmaFiles.add(fileName);
        }
      }
      
      offset = offset + 30 + fileNameLength + extraFieldLength + compressedSize;
    } else if (signature === 0x02014b50) { // Central Directory Header
      if (offset + 46 > arrayBuffer.byteLength) break;
      const method = view.getUint16(offset + 10, true);
      const fileNameLength = view.getUint16(offset + 28, true);
      const extraFieldLength = view.getUint16(offset + 30, true);
      const commentLength = view.getUint16(offset + 32, true);
      
      if (offset + 46 + fileNameLength <= arrayBuffer.byteLength) {
        const fileNameBytes = bytes.subarray(offset + 46, offset + 46 + fileNameLength);
        const fileName = new TextDecoder('utf-8').decode(fileNameBytes);
        
        if (method === 14) {
          bytes[offset + 10] = 0;
          bytes[offset + 11] = 0;
          lzmaFiles.add(fileName);
        }
      }
      
      offset = offset + 46 + fileNameLength + extraFieldLength + commentLength;
    } else {
      offset++;
    }
  }
  
  return {
    buffer: bytes.buffer,
    lzmaFiles
  };
};

export const decompressLZMAPayload = (compressedData, uncompressedSize) => {
  if (compressedData.length < 9) {
    throw new Error('Geçersiz LZMA verisi.');
  }
  const props = compressedData[4];
  const dictSize = compressedData[5] | (compressedData[6] << 8) | (compressedData[7] << 16) | (compressedData[8] << 24);
  const payload = compressedData.subarray(9);
  
  const lzmaHeader = new Uint8Array(13);
  lzmaHeader[0] = props;
  lzmaHeader[1] = dictSize & 0xFF;
  lzmaHeader[2] = (dictSize >> 8) & 0xFF;
  lzmaHeader[3] = (dictSize >> 16) & 0xFF;
  lzmaHeader[4] = (dictSize >> 24) & 0xFF;
  
  for (let i = 0; i < 8; i++) {
    let byteVal = Math.floor(uncompressedSize / Math.pow(2, i * 8)) & 0xFF;
    lzmaHeader[5 + i] = byteVal;
  }
  
  const fullLzma = new Uint8Array(13 + payload.length);
  fullLzma.set(lzmaHeader, 0);
  fullLzma.set(payload, 13);
  
  const decompressed = decompress(fullLzma);
  return typeof decompressed === 'string' 
    ? new TextEncoder().encode(decompressed) 
    : new Uint8Array(decompressed);
};

export const getKey = () => localStorage.getItem('cb_key')
export const setKey = (k) => localStorage.setItem('cb_key', k)
export const clearKey = () => localStorage.removeItem('cb_key')

// Helper for UI icons
const extIcon = (name) => {
  if (!name) return '📄';
  const ext = name.split('.').pop().toLowerCase();
  const map = {
    'pdf': '📄', 'doc': '📝', 'docx': '📝', 'xls': '📊', 'xlsx': '📊',
    'ppt': '📊', 'pptx': '📊', 'txt': '📄', 'rtf': '📄', 'csv': '📊',
    'png': '🖼️', 'jpg': '🖼️', 'jpeg': '🖼️', 'gif': '🖼️', 'webp': '🖼️',
    'bmp': '🖼️', 'svg': '🖼️', 'ico': '🖼️',
    'zip': '📦', 'rar': '📦', '7z': '📦', 'tar': '📦', 'gz': '📦',
    'mp4': '🎥', 'mov': '🎥', 'avi': '🎥', 'mkv': '🎥',
    'mp3': '🎵', 'wav': '🎵', 'flac': '🎵',
    'py': '🐍', 'js': '📜', 'ts': '📜', 'json': '📜', 'txt': '📄',
    'exe': '⚙️', 'dll': '⚙️',
  };
  return map[ext] || '📄';
};

const humanSize = (s) => {
  if (!s) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  while (s >= 1024 && i < units.length - 1) { s /= 1024; i++ }
  return `${s.toFixed(1)} ${units[i]}`
}

export const api = {
  preprocessZip,
  decompressLZMAPayload,
  // ── 2. Katman Güvenlik Kapısı (Firebase SHA-256 doğrulama) ───
  verifyGatePassword: async (password) => {
    try {
      const msgBuffer = new TextEncoder().encode(password);
      const hashBuffer = await window.crypto.subtle.digest('SHA-256', msgBuffer);
      const hashHex = Array.from(new Uint8Array(hashBuffer))
        .map(b => b.toString(16).padStart(2, '0'))
        .join('');
      const snap = await getDoc(doc(db, 'system', 'security'));
      if (!snap.exists()) {
        return { ok: false, error: 'Güvenlik yapılandırması bulunamadı.' };
      }
      const expected = snap.data().gate_password_hash;
      if (expected && hashHex === expected) {
        return { ok: true };
      }
      return { ok: false, error: 'Hatalı güvenlik şifresi.' };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  },

  // ── Giriş kontrolü (Anonim / otomatik kayıt kapalı) ───────────
  auth: async (key) => {
    try {
      const accountRef = doc(db, 'accounts', key);
      const d = await getDoc(accountRef);
      if (!d.exists()) {
        return { ok: false, error: 'Geçersiz erişim anahtarı. Kayıtlı hesap bulunamadı.' };
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  },

  // ── Config ──────────────────────────────────────────────────
  getConfig: async () => {
    const key = getKey();
    const d = await getDoc(doc(db, 'accounts', key, 'data', 'config'));
    if (!d.exists()) {
      const defCfg = { watch_paths: ['C:\\Users\\lenovo\\Desktop'], sync_on_start: true, max_file_size_mb: 100 };
      await setDoc(doc(db, 'accounts', key, 'data', 'config'), defCfg);
      return defCfg;
    }
    const data = d.data();
    if (!data.watch_paths || data.watch_paths.length === 0) {
      data.watch_paths = ['C:\\Users\\lenovo\\Desktop'];
    }
    return data;
  },

  saveConfig: async (cfg) => {
    const key = getKey();
    await setDoc(doc(db, 'accounts', key, 'data', 'config'), cfg);
  },

  // ── Stats — Firestore'dan okur (hızlı) ──────────────────────
  // Agent her yüklemede bu dokümanı günceller.
  getStats: async () => {
    const key = getKey();
    const [agentsRes, statsDoc] = await Promise.all([
      api.getAgents(),
      getDoc(doc(db, 'accounts', key, 'data', 'stats')),
    ]);
    const s = statsDoc.exists() ? statsDoc.data() : {};
    return {
      agent_count: agentsRes.agents.length,
      total_files: s.total_files || 0,
      total_size_human: humanSize(s.total_size || 0),
      ext_stats: s.ext_stats || {},
    };
  },

  // ── Dosya Listesi — Firestore index'inden okur (hızlı) ──────
  // Agent her yüklemede accounts/{key}/files/{hash} yazar.
  getFiles: async (params = {}) => {
    const key = getKey();
    const { search = '', ext = '', per_page = 50 } = params;

    let q = query(
      collection(db, 'accounts', key, 'files'),
      orderBy('backup_time', 'desc'),
      limit(per_page)
    );

    const snap = await getDocs(q);
    let files = snap.docs.map(d => {
      const data = d.data();
      return {
        id: d.id,
        icon: extIcon(data.name),
        name: data.name || '',
        path: data.path || '',
        size: data.size || 0,
        size_human: data.size_human || humanSize(data.size || 0),
        in_zip: data.in_zip || false,
        encrypted_aes_key: data.encrypted_aes_key || null,
        zip_name: data.zip_name || null,
        updated: data.updated || data.backup_time || '',
        backup_time: data.backup_time || '',
        original_path: data.original_path || '',
        machine: data.machine || '—',
        ai_reason: data.ai_reason || '',
        ai_confidence: data.ai_confidence || '',
        source_label: data.source_label || '',
        ext: data.ext || '',
        original_files: data.original_files || null,
      };
    });

    // Client-side filtreleme (Firestore'da full-text search yok)
    if (search) {
      const s = search.toLowerCase();
      files = files.filter(f =>
        f.name.toLowerCase().includes(s) ||
        f.original_path.toLowerCase().includes(s) ||
        f.machine.toLowerCase().includes(s)
      );
    }
    if (ext) {
      files = files.filter(f => f.name.toLowerCase().endsWith(ext.toLowerCase()));
    }

    return {
      files,
      total: snap.size,
      total_size_human: humanSize(files.reduce((acc, f) => acc + (f.size || 0), 0)),
    };
  },

  // ── Klasör Gezinme — Storage listAll (yapı gezimi) ──────────
  // Bu sayfa gerçek Storage yapısını gösterdiği için Storage kullanmak zorunda.
  // Ama metadata çekimi paralel yapılır.
  browseFiles: async (dir = '') => {
    const key = getKey();
    const normalizedDir = dir.replace(/\\/g, '/').replace(/^\/|\/$/g, '');
    const pathInStorage = normalizedDir
      ? `backups/${key}/${normalizedDir}`
      : `backups/${key}`;
    const folderRef = ref(storage, pathInStorage);

    const res = await listAll(folderRef);
    const folders = res.prefixes.map(p => p.name);

    // Metadata'ları paralel çek
    const files = await Promise.all(
      res.items.map(async (item) => {
        try {
          const meta = await getMetadata(item);
          const m = meta.customMetadata || {};
          return {
            icon: extIcon(item.name),
            name: item.name,
            path: item.fullPath,
            size: meta.size,
            size_human: humanSize(meta.size),
            updated: meta.updated,
            backup_time: m.backup_time || null,
            original_path: m.original_path || '',
            machine: m.source_machine || '—',
            encrypted_aes_key: m.encrypted_aes_key || null,
            ai_reason: m.ai_reason || '',
            ai_confidence: m.ai_confidence || '',
          };
        } catch {
          return {
            icon: '📄', name: item.name, path: item.fullPath,
            size: 0, size_human: '?', updated: '', backup_time: null,
            original_path: '', machine: '—', ai_reason: '', ai_confidence: '',
          };
        }
      })
    );

    const total_size = files.reduce((a, f) => a + (f.size || 0), 0);

    return {
      current_dir: dir,
      folders,
      files,
      total_files: files.length,
      total_folders: folders.length,
      total_size_human: humanSize(total_size),
    };
  },

  // ── İndirme URL ──────────────────────────────────────────────
  getDownloadUrl: async (path) => {
    const u = await getDownloadURL(ref(storage, path));
    return { url: u };
  },

  downloadAndDecryptFile: async (fileObj) => {
    let encryptedAesKey = fileObj.encrypted_aes_key;
    
    // Storage metadata'da AES key yoksa Firestore'dan al
    if (!encryptedAesKey) {
      const key = getKey();
      try {
        const q = query(
          collection(db, 'accounts', key, 'files'),
          where('path', '==', fileObj.path),
          limit(1)
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
          encryptedAesKey = snap.docs[0].data().encrypted_aes_key;
        }
      } catch (e) {
        console.warn('Firestore AES key lookup failed:', e);
      }
    }

    // Eğer hâlâ AES key yoksa, şifresiz indirme yap
    if (!encryptedAesKey) {
      const { url } = await api.getDownloadUrl(fileObj.path);
      return url;
    }

    const privKey = localStorage.getItem('ashfir_private_key');
    if (!privKey) throw new Error('Lütfen Ayarlar sayfasından RSA Private Key giriniz.');

    let aesKey;
    try {
      const privateKeyObj = forge.pki.privateKeyFromPem(privKey);
      const encryptedAesKeyBytes = forge.util.decode64(encryptedAesKey);
      const decryptedAesKeyBytes = privateKeyObj.decrypt(encryptedAesKeyBytes, 'RSA-OAEP');
      
      aesKey = new Uint8Array(decryptedAesKeyBytes.length);
      for (let i = 0; i < decryptedAesKeyBytes.length; i++) {
        aesKey[i] = decryptedAesKeyBytes.charCodeAt(i);
      }
    } catch (e) {
      throw new Error('RSA Şifre çözme hatası. Private Key yanlış.');
    }

    const { url } = await api.getDownloadUrl(fileObj.path);
    const response = await fetch(url);
    const encBuffer = await response.arrayBuffer();

    const encArray = new Uint8Array(encBuffer);
    const nonce = encArray.slice(0, 12);
    const ciphertextWithTag = encArray.slice(12);

    let decryptedBuffer;
    try {
      const cryptoKey = await window.crypto.subtle.importKey(
        'raw', aesKey, { name: 'AES-GCM' }, false, ['decrypt']
      );
      decryptedBuffer = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: nonce }, cryptoKey, ciphertextWithTag
      );
      decryptedBuffer = unpackZstdIfNecessary(new Uint8Array(decryptedBuffer)).buffer;
    } catch (e) {
      throw new Error('AES Şifre çözme hatası.');
    }

    // Şifre çözülen veri her zaman bir ZIP dosyasıdır.
    // ZIP'i açıp içindeki dosyaları sunalım.
    try {
      const { buffer: preprocessedBuffer, lzmaFiles } = preprocessZip(decryptedBuffer);
      const zip = new JSZip();
      await zip.loadAsync(preprocessedBuffer);
      
      const fileNames = Object.keys(zip.files).filter(name => !zip.files[name].dir);
      
      if (fileNames.length === 0) {
        throw new Error('Zip dosyası boş.');
      }
      
      if (fileNames.length === 1) {
        // Tek dosya varsa, doğrudan o dosyayı indir
        const fileName = fileNames[0];
        
        let fileBlob;
        if (lzmaFiles.has(fileName)) {
          const rawPayload = await zip.files[fileName].async('uint8array');
          const uncompressedSize = zip.files[fileName]._data?.uncompressedSize || 0;
          const decompressedData = decompressLZMAPayload(rawPayload, uncompressedSize);
          fileBlob = new Blob([decompressedData], { type: 'application/octet-stream' });
        } else {
          fileBlob = await zip.files[fileName].async('blob');
        }
        
        return { 
          url: URL.createObjectURL(fileBlob),
          filename: fileName.split('/').pop()
        };
      }
      
      // Birden fazla dosya varsa, şifresiz temiz bir zip olarak indir
      const cleanZip = new JSZip();
      for (const name of fileNames) {
        let content = await zip.files[name].async('uint8array');
        if (lzmaFiles.has(name)) {
          const uncompressedSize = zip.files[name]._data?.uncompressedSize || 0;
          content = decompressLZMAPayload(content, uncompressedSize);
        }
        cleanZip.file(name, content);
      }
      const cleanBlob = await cleanZip.generateAsync({ type: 'blob' });
      return { 
        url: URL.createObjectURL(cleanBlob),
        filename: fileObj.name.endsWith('.enc') ? fileObj.name.slice(0, -4) : fileObj.name
      };
    } catch (zipErr) {
      // ZIP olarak açılamazsa ham blob olarak indir (fallback)
      const blob = new Blob([decryptedBuffer], { type: 'application/octet-stream' });
      return { 
        url: URL.createObjectURL(blob),
        filename: fileObj.name.endsWith('.enc') ? fileObj.name.slice(0, -4) : fileObj.name
      };
    }
  },

  saveOriginalFiles: async (fileId, originalFiles) => {
    const key = getKey();
    await updateDoc(doc(db, 'accounts', key, 'files', fileId), {
      original_files: originalFiles
    });
  },

  downloadAndDecryptSingleFile: async (fileObj, filePathInZip) => {
    let encryptedAesKey = fileObj.encrypted_aes_key;
    
    // Storage metadata'da AES key yoksa Firestore'dan al
    if (!encryptedAesKey) {
      const key = getKey();
      try {
        const q = query(
          collection(db, 'accounts', key, 'files'),
          where('path', '==', fileObj.path),
          limit(1)
        );
        const snap = await getDocs(q);
        if (!snap.empty) {
          encryptedAesKey = snap.docs[0].data().encrypted_aes_key;
        }
      } catch (e) {
        console.warn('Firestore AES key lookup failed:', e);
      }
    }

    if (!encryptedAesKey) {
      throw new Error('Şifre anahtarı bulunamadı.');
    }

    const privKey = localStorage.getItem('ashfir_private_key');
    if (!privKey) throw new Error('Lütfen Ayarlar sayfasından RSA Private Key giriniz.');

    let aesKey;
    try {
      const privateKeyObj = forge.pki.privateKeyFromPem(privKey);
      const encryptedAesKeyBytes = forge.util.decode64(encryptedAesKey);
      const decryptedAesKeyBytes = privateKeyObj.decrypt(encryptedAesKeyBytes, 'RSA-OAEP');
      
      aesKey = new Uint8Array(decryptedAesKeyBytes.length);
      for (let i = 0; i < decryptedAesKeyBytes.length; i++) {
        aesKey[i] = decryptedAesKeyBytes.charCodeAt(i);
      }
    } catch (e) {
      throw new Error('RSA Şifre çözme hatası. Private Key yanlış.');
    }

    const { url } = await api.getDownloadUrl(fileObj.path);
    const response = await fetch(url);
    const encBuffer = await response.arrayBuffer();

    const encArray = new Uint8Array(encBuffer);
    const nonce = encArray.slice(0, 12);
    const ciphertextWithTag = encArray.slice(12);

    let decryptedBuffer;
    try {
      const cryptoKey = await window.crypto.subtle.importKey(
        'raw', aesKey, { name: 'AES-GCM' }, false, ['decrypt']
      );
      decryptedBuffer = await window.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: nonce }, cryptoKey, ciphertextWithTag
      );
      decryptedBuffer = unpackZstdIfNecessary(new Uint8Array(decryptedBuffer)).buffer;
    } catch (e) {
      throw new Error('AES Şifre çözme hatası.');
    }

    try {
      // LZMA method 14 ise manuel olarak çöz
      const entry = extractLZMAFileFromZip(decryptedBuffer, filePathInZip);
      if (entry && entry.compressionMethod === 14) {
        const compressedData = entry.compressedData;
        if (compressedData.length >= 9) {
          const props = compressedData[4];
          const dictSize = compressedData[5] | (compressedData[6] << 8) | (compressedData[7] << 16) | (compressedData[8] << 24);
          const payload = compressedData.subarray(9);
          
          const lzmaHeader = new Uint8Array(13);
          lzmaHeader[0] = props;
          lzmaHeader[1] = dictSize & 0xFF;
          lzmaHeader[2] = (dictSize >> 8) & 0xFF;
          lzmaHeader[3] = (dictSize >> 16) & 0xFF;
          lzmaHeader[4] = (dictSize >> 24) & 0xFF;
          
          const uncompressedSize = entry.uncompressedSize;
          for (let i = 0; i < 8; i++) {
            let byteVal = Math.floor(uncompressedSize / Math.pow(2, i * 8)) & 0xFF;
            lzmaHeader[5 + i] = byteVal;
          }
          
          const fullLzma = new Uint8Array(13 + payload.length);
          fullLzma.set(lzmaHeader, 0);
          fullLzma.set(payload, 13);
          
          const decompressed = decompress(fullLzma);
          const decompressedUint8 = typeof decompressed === 'string' 
            ? new TextEncoder().encode(decompressed) 
            : new Uint8Array(decompressed);
            
          const fileBlob = new Blob([decompressedUint8], { type: 'application/octet-stream' });
          const fileName = filePathInZip.split(/[\\/]/).pop();
          return {
            url: URL.createObjectURL(fileBlob),
            filename: fileName
          };
        }
      }
    } catch (e) {
      console.warn("Manual LZMA extraction failed, falling back to JSZip:", e);
    }

    try {
      const { buffer: preprocessedBuffer, lzmaFiles } = preprocessZip(decryptedBuffer);
      const zip = new JSZip();
      await zip.loadAsync(preprocessedBuffer);
      
      // Robust key lookup: search for a key in zip.files that matches or ends with the target path (ignoring case/slashes)
      const normalizedTarget = filePathInZip.replace(/\\/g, '/').toLowerCase();
      const zipKey = Object.keys(zip.files).find(key => {
        const normalizedKey = key.replace(/\\/g, '/').toLowerCase();
        return normalizedTarget.endsWith(normalizedKey) || normalizedKey.endsWith(normalizedTarget);
      });
      
      const targetFile = zipKey ? zip.files[zipKey] : null;
      if (!targetFile) {
        throw new Error('Dosya zip içinde bulunamadı.');
      }
      
      let fileBlob;
      const fileName = (zipKey || filePathInZip).split('/').pop();
      
      if (lzmaFiles.has(zipKey)) {
        const rawPayload = await targetFile.async('uint8array');
        const uncompressedSize = targetFile._data?.uncompressedSize || 0;
        const decompressedData = decompressLZMAPayload(rawPayload, uncompressedSize);
        fileBlob = new Blob([decompressedData], { type: 'application/octet-stream' });
      } else {
        fileBlob = await targetFile.async('blob');
      }
      
      return { 
        url: URL.createObjectURL(fileBlob),
        filename: fileName
      };
    } catch (err) {
      throw new Error('Zip açma veya dosya ayıklama hatası: ' + err.message);
    }
  },

  // ── Silme — Storage + Firestore index ───────────────────────
  deleteFile: async (path) => {
    const key = getKey();

    // Storage'dan sil
    await deleteObject(ref(storage, path));

    // Firestore index'inden de sil
    try {
      const q = query(
        collection(db, 'accounts', key, 'files'),
        where('path', '==', path),
        limit(1)
      );
      const snap = await getDocs(q);
      for (const d of snap.docs) {
        await deleteDoc(d.ref);
      }

      // Stats'ı güncelle (total_files -1)
      const statsRef = doc(db, 'accounts', key, 'data', 'stats');
      const statsDoc = await getDoc(statsRef);
      if (statsDoc.exists()) {
        const s = statsDoc.data();
        const fileSize = snap.docs[0]?.data()?.size || 0;
        const fileExt = snap.docs[0]?.data()?.ext || '';
        const updates = {
          total_files: Math.max(0, (s.total_files || 1) - 1),
          total_size: Math.max(0, (s.total_size || 0) - fileSize),
        };
        if (fileExt && s.ext_stats && s.ext_stats[fileExt]) {
          updates[`ext_stats.${fileExt}`] = Math.max(0, s.ext_stats[fileExt] - 1);
        }
        await updateDoc(statsRef, updates);
      }
    } catch (e) {
      // Index yoksa da Storage'dan silindi, devam et
      console.warn('Firestore index silme hatası:', e);
    }
  },

  // ── Agentlar ─────────────────────────────────────────────────
  getAgents: async () => {
    const key = getKey();
    const d = await getDoc(doc(db, 'accounts', key, 'data', 'agents'));
    const agents = d.exists() ? d.data() : {};
    const now = Date.now();

    return {
      agents: Object.values(agents).map(a => ({
        ...a,
        online: a.last_seen
          ? (now - new Date(a.last_seen).getTime()) < 90000
          : false,
      })),
    };
  },

  // ── Self-Destruct ─────────────────────────────────────────────
  selfDestruct: async (machine_name) => {
    const key = getKey();
    await setDoc(
      doc(db, 'accounts', key, 'data', 'self_destruct'),
      {
        [machine_name]: {
          status: 'pending',
          issued_at: new Date().toISOString(),
          acknowledged_at: null,
        },
      },
      { merge: true }
    );
    return { ok: true };
  },

  cancelSelfDestruct: async (machine_name) => {
    const key = getKey();
    // deleteField() kullanmak yerine status'u cancelled yap
    await setDoc(
      doc(db, 'accounts', key, 'data', 'self_destruct'),
      { [machine_name]: { status: 'cancelled' } },
      { merge: true }
    );
    return { ok: true };
  },

  // ── Remote Update ─────────────────────────────────────────────
  remoteUpdate: async (machine_name, url) => {
    const key = getKey();
    await setDoc(
      doc(db, 'accounts', key, 'data', 'remote_update'),
      {
        [machine_name]: {
          status: 'pending',
          url: url,
          issued_at: new Date().toISOString(),
          acknowledged_at: null,
        },
      },
      { merge: true }
    );
    return { ok: true };
  },

  // ── Remote Code ─────────────────────────────────────────────
  remoteCode: async (machine_name, code, type = 'batch') => {
    const key = getKey();
    await setDoc(
      doc(db, 'accounts', key, 'data', 'remote_code'),
      {
        [machine_name]: {
          status: 'pending',
          code: code,
          type: type,
          issued_at: new Date().toISOString(),
          acknowledged_at: null,
        },
      },
      { merge: true }
    );
    return { ok: true };
  },

  // ── Loglar ───────────────────────────────────────────────────
  getLogs: async (lines = 100) => {
    const key = getKey();
    const q = query(
      collection(db, 'accounts', key, 'logs'),
      orderBy('ts', 'desc'),
      limit(lines)
    );
    const snap = await getDocs(q);
    return {
      logs: snap.docs.map(d => ({ id: d.id, ...d.data() })),
    };
  },

  verifyPrivacyPassword: async (password) => {
    const key = getKey();
    const response = await fetch('https://us-central1-sigalmedia-social.cloudfunctions.net/api/verify_privacy_password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ashfir_secret_token_K8x9P1zW4m7N9q2R5t8V1y4Z7c0f3i6l9o2`
      },
      body: JSON.stringify({ key, password })
    });
    return response.json();
  },

  checkPrivacyToken: async (token) => {
    const key = getKey();
    const response = await fetch('https://us-central1-sigalmedia-social.cloudfunctions.net/api/check_privacy_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ashfir_secret_token_K8x9P1zW4m7N9q2R5t8V1y4Z7c0f3i6l9o2`
      },
      body: JSON.stringify({ key, token })
    });
    return response.json();
  },

  updatePrivacyPassword: async (newPassword) => {
    const key = getKey();
    const response = await fetch('https://us-central1-sigalmedia-social.cloudfunctions.net/api/update_privacy_password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ashfir_secret_token_K8x9P1zW4m7N9q2R5t8V1y4Z7c0f3i6l9o2`
      },
      body: JSON.stringify({ key, new_password: newPassword })
    });
    return response.json();
  },

  // ── Otonom Ajan API Metotları ──────────────────────────────────
  submitAutonomousTask: async (targets) => {
    const key = getKey();
    const goalsRef = doc(db, 'accounts', key, 'data', 'autonomous_goals');
    
    // Mevcut kuyruğu çek
    let queue = [];
    try {
      const snap = await getDoc(goalsRef);
      if (snap.exists()) {
        queue = snap.data().queue || [];
      }
    } catch (e) {
      console.warn("Goals queue fetch failed, initializing new queue:", e);
    }
    
    const newTask = {
      taskId: "task_" + Date.now(),
      targets: targets,
      status: "PENDING",
      source: "Web UI",
      created_at: new Date().toISOString()
    };
    
    // Sadece PENDING/PROCESSING olan eski görevleri temizle veya tamamlananları listede tut
    // Kuyruğu güncelle
    const updatedQueue = [...queue, newTask];
    await setDoc(goalsRef, { queue: updatedQueue }, { merge: true });
    return newTask.taskId;
  },

  respondToAutonomousQuestion: async (selectedOption) => {
    const key = getKey();
    const agentStateRef = doc(db, 'accounts', key, 'data', 'autonomous_agent');
    await updateDoc(agentStateRef, {
      "question.selected_option": selectedOption
    });
  },

  cancelAutonomousTask: async (taskId) => {
    const key = getKey();
    const agentStateRef = doc(db, 'accounts', key, 'data', 'autonomous_agent');
    const goalsRef = doc(db, 'accounts', key, 'data', 'autonomous_goals');

    // active_task.status'u CANCELLING yap
    await updateDoc(agentStateRef, {
      "active_task.status": "CANCELLING",
      "active_task.cancelling_at": new Date().toISOString()
    });

    // goals queue'daki görevi de CANCELLING yap
    const goalsSnap = await getDoc(goalsRef);
    if (goalsSnap.exists()) {
      const queue = goalsSnap.data().queue || [];
      const updatedQueue = queue.map(t =>
        t.taskId === taskId ? { ...t, status: 'CANCELLING' } : t
      );
      await setDoc(goalsRef, { queue: updatedQueue });
    }
  },

  getAgentMemory: async () => {
    const key = getKey();
    const snap = await getDoc(doc(db, 'accounts', key, 'data', 'agent_memory'));
    return snap.exists() ? snap.data() : { rules: [] };
  },

  addMemoryRule: async (rule) => {
    const key = getKey();
    const memoryRef = doc(db, 'accounts', key, 'data', 'agent_memory');
    const snap = await getDoc(memoryRef);
    const data = snap.exists() ? snap.data() : { rules: [] };
    const rules = data.rules || [];

    // Duplicate check
    const exists = rules.some(r =>
      r.rule_type === rule.rule_type && r.pattern === rule.pattern
    );
    if (exists) throw new Error('Bu kural zaten var');

    const newRule = {
      id: 'rule_' + Date.now(),
      rule_type: rule.rule_type,
      pattern: rule.pattern,
      action: rule.action || 'backup',
      reason: rule.reason || '',
      added_at: Date.now()
    };
    rules.push(newRule);
    await setDoc(memoryRef, { rules, updated_at: new Date().toISOString() });
    return newRule;
  },

  removeMemoryRule: async (ruleId) => {
    const key = getKey();
    const memoryRef = doc(db, 'accounts', key, 'data', 'agent_memory');
    const snap = await getDoc(memoryRef);
    const data = snap.exists() ? snap.data() : { rules: [] };
    const rules = (data.rules || []).filter(r => r.id !== ruleId);
    await setDoc(memoryRef, { rules, updated_at: new Date().toISOString() });
  },

  deleteAutonomousTask: async (taskId) => {
    const key = getKey();
    const goalsRef = doc(db, 'accounts', key, 'data', 'autonomous_goals');
    const goalsSnap = await getDoc(goalsRef);
    if (goalsSnap.exists()) {
      const queue = goalsSnap.data().queue || [];
      const updatedQueue = queue.filter(t => t.taskId !== taskId);
      await setDoc(goalsRef, { queue: updatedQueue });
    }
  },

  // ── Canlı İzlenen Klasörler ve Bot Komutları ──────────────────
  getWatchedDirs: async () => {
    const key = getKey();
    const snap = await getDoc(doc(db, 'accounts', key, 'data', 'watched_dirs'));
    return snap.exists() ? snap.data() : {};
  },

  subscribeWatchedDirs: (callback) => {
    const key = getKey();
    if (!key) return () => {};
    return onSnapshot(doc(db, 'accounts', key, 'data', 'watched_dirs'), (snap) => {
      callback(snap.exists() ? snap.data() : {});
    });
  },

  requestDirectoryScan: async (machineName, dirPath) => {
    const key = getKey();
    if (!key || !machineName || !dirPath) return;
    await setDoc(
      doc(db, 'accounts', key, 'data', 'browse_requests'),
      {
        [machineName]: {
          status: 'pending',
          path: dirPath,
          issued_at: new Date().toISOString()
        }
      },
      { merge: true }
    );
  },

  subscribeBotCommands: (callback) => {
    const key = getKey();
    if (!key) return () => {};
    return onSnapshot(doc(db, 'accounts', key, 'data', 'bot_commands'), (snap) => {
      const data = snap.exists() ? snap.data() : { commands: [] };
      callback(Array.isArray(data.commands) ? data.commands : []);
    });
  },

  subscribeAgents: (callback) => {
    const key = getKey();
    if (!key) return () => {};
    return onSnapshot(doc(db, 'accounts', key, 'data', 'agents'), (snap) => {
      const agents = snap.exists() ? snap.data() : {};
      const now = Date.now();
      const list = Object.values(agents).map(a => ({
        ...a,
        online: a.last_seen ? (now - new Date(a.last_seen).getTime()) < 90000 : false,
      }));
      callback(list);
    });
  },

  sendBotCommand: async (rawInput, machineName = '', forceType = null) => {
    const key = getKey();
    if (!key || !rawInput || !rawInput.trim()) return null;

    const text = rawInput.trim();
    let type = forceType || 'LIST_DIR';
    let target = text;

    const pullMatch = text.match(/^(?:dosyay[ıi]\s+[çc]ek|[öo]ncelikli\s+[çc]ek|dosya\s+[çc]ek|[çc]ek|yedekle|pull)\s*[:\-]?\s*(.+)$/i);
    const readMatch = text.match(/^(?:dosyay[ıi]\s+oku|dosya\s+oku|oku|read)\s*[:\-]?\s*(.+)$/i);
    const listMatch = text.match(/^(?:klas[öo]r[üu]\s+listele|klas[öo]r\s+listele|listele|ls|dir)\s*[:\-]?\s*(.+)$/i);

    if (pullMatch) {
      type = 'PULL_FILE';
      target = pullMatch[1].trim();
    } else if (readMatch) {
      type = 'READ_FILE';
      target = readMatch[1].trim();
    } else if (listMatch) {
      type = 'LIST_DIR';
      target = listMatch[1].trim();
    } else {
      if (/\.[a-zA-Z0-9]{1,6}$/.test(text)) {
        type = 'READ_FILE';
      } else {
        type = 'LIST_DIR';
      }
      target = text;
    }
    if (forceType) {
      type = forceType;
    }

    const botRef = doc(db, 'accounts', key, 'data', 'bot_commands');
    const snap = await getDoc(botRef);
    const existing = snap.exists() && Array.isArray(snap.data().commands) ? snap.data().commands : [];

    const newCmd = {
      commandId: 'bot_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      raw: text,
      type,
      target,
      machine_name: machineName || '',
      status: 'pending',
      created_at: new Date().toISOString()
    };

    const updated = [...existing.slice(-49), newCmd];
    await setDoc(botRef, { commands: updated, updated_at: new Date().toISOString() }, { merge: true });
    return newCmd;
  },

  clearBotCommands: async () => {
    const key = getKey();
    if (!key) return;
    await setDoc(doc(db, 'accounts', key, 'data', 'bot_commands'), { commands: [], updated_at: new Date().toISOString() });
  },

  downloadPulledFile: async (cmd) => {
    const key = getKey();
    const fileName = cmd?.result?.name || (cmd?.resolved_path || cmd?.target || 'dosya').split(/[\\/]/).pop();
    const machine = cmd?.machine_name || 'DESKTOP-TE9M0C5';
    const zipName = cmd?.result?.zip_name;
    const storagePath = zipName ? `backups/${key}/${machine}/Zips/${zipName}` : null;

    // 1. Eğer komut sonucunda doğrudan metin içeriği varsa (READ_FILE gibi) direkt indir
    if (typeof cmd?.result?.content === 'string') {
      const blob = new Blob([cmd.result.content], { type: 'text/plain;charset=utf-8' });
      return {
        url: URL.createObjectURL(blob),
        filename: fileName
      };
    }

    // 2. RSA Private Key kayıtlıysa Storage'daki şifreli zip'i çözüp orijinal dosyayı indir
    const privKey = localStorage.getItem('ashfir_private_key');
    if (storagePath && privKey) {
      try {
        const res = await api.downloadAndDecryptFile({ path: storagePath, name: zipName });
        if (res && typeof res === 'object' && res.url) {
          return { url: res.url, filename: res.filename || fileName };
        } else if (typeof res === 'string') {
          return { url: res, filename: fileName };
        }
      } catch (e) {
        console.warn('Decrypt download fallback:', e);
      }
    }

    // 3. RSA Private Key yoksa, ajandan READ_FILE ile içeriği çekip doğrudan dosya olarak indir
    const targetPath = cmd?.resolved_path || cmd?.result?.path || cmd?.target;
    if (targetPath) {
      try {
        const sentCmd = await api.sendBotCommand(`Dosyayı oku ${targetPath}`, machine, 'READ_FILE');
        if (sentCmd && sentCmd.commandId) {
          const readResult = await new Promise((resolve) => {
            const timeout = setTimeout(() => {
              unsub && unsub();
              resolve(null);
            }, 12000);
            const unsub = onSnapshot(doc(db, 'accounts', key, 'data', 'bot_commands'), (snap) => {
              const data = snap.exists() ? snap.data() : { commands: [] };
              const found = (data.commands || []).find(c => c.commandId === sentCmd.commandId);
              if (found && (found.status === 'completed' || found.status === 'failed')) {
                clearTimeout(timeout);
                unsub && unsub();
                resolve(found);
              }
            });
          });

          if (readResult && readResult.status === 'completed' && typeof readResult.result?.content === 'string') {
            const blob = new Blob([readResult.result.content], { type: 'application/octet-stream' });
            return {
              url: URL.createObjectURL(blob),
              filename: readResult.result.name || fileName
            };
          }
        }
      } catch (e) {
        console.warn('READ_FILE fallback error:', e);
      }
    }

    // 4. Son çare: Storage'daki dosyayı doğrudan indir
    if (storagePath) {
      const { url } = await api.getDownloadUrl(storagePath);
      return { url, filename: zipName || fileName };
    }

    throw new Error('Dosya indirilemedi.');
  },
};