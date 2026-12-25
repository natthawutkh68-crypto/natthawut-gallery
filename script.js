const API_URL = 'https://script.google.com/macros/s/AKfycby-q0bGw2p66ls83EKM-JXYnRddGa0HB-Z7UHo9uXxaRDfhlQMzOhDKbVEihD1yiWXE/exec';
const MODEL_URL = 'https://justadudewhohacks.github.io/face-api.js/models';

// อ่านรหัสโฟลเดอร์จาก URL (เช่น ?album=1aBcDeFg...)
const urlParams = new URLSearchParams(window.location.search);
const currentAlbumId = urlParams.get('album') || '';

let allPhotos = [];
let displayedPhotos = []; // เก็บรายการรูปที่กำลังโชว์อยู่ (ทั้งหมด หรือ เฉพาะที่ค้นหาเจอ)
let currentLightboxIndex = 0;
let currentDriveUrl = currentAlbumId ? `https://drive.google.com/drive/folders/${currentAlbumId}` : '';

let modelsLoaded = false;
const faceDescriptorsCache = new Map();

const galleryEl = document.getElementById('gallery');
const heroTitleEl = document.querySelector('.hero-title');
const photoCounter = document.getElementById('photoCounter');
const driveFallbackBtn = document.getElementById('driveFallbackBtn');
const faceUploadEl = document.getElementById('faceUpload');
const resetBtn = document.getElementById('resetBtn');
const statusBanner = document.getElementById('statusBanner');
const statusText = document.getElementById('statusText');
const previewFace = document.getElementById('previewFace');

// ปรับความละเอียด AI ให้จับภาพระยะครึ่งตัว / ใส่แว่น / ใส่หมวกได้แม่นขึ้น
const detectorOptions = new faceapi.TinyFaceDetectorOptions({ inputSize: 512, scoreThreshold: 0.3 });

window.addEventListener('DOMContentLoaded', () => {
  fetchPhotos();
  loadFaceModels();
});

async function fetchPhotos() {
  try {
    // บังคับล้างแคชเก่าในเครื่องลูกค้าทุกครั้งที่เปิดหน้าเว็บ เพื่อป้องกันลิงก์เสียค้าง
    sessionStorage.clear();

    const fetchUrl = currentAlbumId ? `${API_URL}?folderId=${currentAlbumId}` : API_URL;
    const res = await fetch(fetchUrl);
    const data = await res.json();

    if (data.error) {
      photoCounter.innerText = data.error;
      galleryEl.innerHTML = `<div class="empty-state">${data.error}</div>`;
      return;
    }

    applyAlbumData(data);
  } catch (err) {
    if (allPhotos.length === 0) {
      photoCounter.innerText = 'ไม่สามารถเชื่อมต่ออัลบั้มได้';
      galleryEl.innerHTML = `<div class="empty-state">เกิดข้อผิดพลาดในการโหลดรูปภาพ กรุณารีเฟรชหน้าเว็บอีกครั้ง</div>`;
    }
    console.error(err);
  }
}

function applyAlbumData(data) {
  allPhotos = data.photos || [];
  if (data.albumName) heroTitleEl.innerText = data.albumName;
  if (data.driveUrl) {
    currentDriveUrl = data.driveUrl;
    driveFallbackBtn.href = currentDriveUrl;
    driveFallbackBtn.classList.remove('hidden');
  }
  photoCounter.innerText = `ทั้งหมด ${allPhotos.length} ภาพ • แตะที่รูปเพื่อขยายหรือกดดาวน์โหลด`;
  renderGallery(allPhotos);
}

// ฟังก์ชันสำรองขั้นที่ 3: ดึงรูปผ่าน Apps Script โดยตรง (ทะลุบล็อกมือถือทุกเครื่อง)
async function loadFallbackBase64(imgElement, fileId) {
  if (imgElement.dataset.fallbackDone) return;
  imgElement.dataset.fallbackDone = 'true';
  try {
    const res = await fetch(`${API_URL}?action=getScanThumb&id=${fileId}`);
    const data = await res.json();
    if (data.base64) {
      imgElement.src = data.base64;
    }
  } catch (err) {
    console.warn('Fallback failed for:', fileId);
  }
}

function renderGallery(photos) {
  displayedPhotos = photos || [];
  if (displayedPhotos.length === 0) {
    galleryEl.innerHTML = `<div class="empty-state">ไม่พบรูปภาพในอัลบั้มนี้</div>`;
    return;
  }

  galleryEl.innerHTML = displayedPhotos.map((photo, index) => {
    const tier1Url = `https://lh3.googleusercontent.com/d/${photo.id}=w600`;
    const tier2Url = `https://drive.google.com/uc?export=view&id=${photo.id}`;
    photo.thumbUrl = `https://lh3.googleusercontent.com/d/${photo.id}=w1200`;

    return `
      <div class="photo-item" onclick="openLightbox(${index})">
        <img 
          src="${tier1Url}" 
          alt="${photo.name}" 
          loading="lazy" 
          referrerpolicy="no-referrer"
          onerror="if (!this.dataset.triedTier2) { this.dataset.triedTier2 = 'true'; this.src = '${tier2Url}'; } else { loadFallbackBase64(this, '${photo.id}'); }"
        >
        <button class="quick-dl-btn" onclick="event.stopPropagation(); directDownload('${photo.id}', '${photo.name}', this)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
            <polyline points="7 10 12 15 17 10"></polyline>
            <line x1="12" y1="15" x2="12" y2="3"></line>
          </svg>
          <span>โหลด</span>
        </button>
      </div>
    `;
  }).join('');
}

async function directDownload(fileId, fileName, btnElement) {
  const originalHTML = btnElement.innerHTML;
  btnElement.innerHTML = `<span>กำลังโหลด...</span>`;
  btnElement.disabled = true;

  try {
    const res = await fetch(`${API_URL}?action=getBase64&id=${fileId}`);
    const data = await res.json();

    if (data.base64) {
      const link = document.createElement('a');
      link.href = data.base64;
      link.download = fileName || 'photo.jpg';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else {
      alert('ไม่สามารถดาวน์โหลดไฟล์นี้ได้ กรุณาลองกดเปิดผ่านลิงก์ Google Drive สำรองด้านบนครับ');
    }
  } catch (err) {
    console.error(err);
    alert('เกิดข้อผิดพลาดในการดาวน์โหลด');
  } finally {
    btnElement.innerHTML = originalHTML;
    btnElement.disabled = false;
  }
}

/* ================= ระบบ Lightbox เลื่อนดูรูปต่อเนื่อง ================= */
const lightbox = document.getElementById('lightbox');
const lightboxBody = document.getElementById('lightboxBody');
const lightboxImg = document.getElementById('lightboxImg');
const lightboxName = document.getElementById('lightboxName');
const lightboxCounter = document.getElementById('lightboxCounter');
const lightboxDownloadBtn = document.getElementById('lightboxDownloadBtn');

function openLightbox(index) {
  if (!displayedPhotos[index]) return;
  currentLightboxIndex = index;
  updateLightboxContent();
  lightbox.classList.remove('hidden');
  document.body.style.overflow = 'hidden'; // ล็อกหน้าจอหลักไม่ให้เลื่อนตาม
}

function updateLightboxContent() {
  const photo = displayedPhotos[currentLightboxIndex];
  if (!photo) return;
  
  lightboxImg.style.opacity = '0.4';
  lightboxImg.dataset.fallbackDone = '';
  lightboxImg.onerror = () => loadFallbackBase64(lightboxImg, photo.id);
  lightboxImg.src = photo.thumbUrl;
  lightboxImg.onload = () => { lightboxImg.style.opacity = '1'; };
  
  lightboxName.innerText = photo.name;
  lightboxCounter.innerText = `${currentLightboxIndex + 1} / ${displayedPhotos.length}`;
  lightboxDownloadBtn.onclick = () => directDownload(photo.id, photo.name, lightboxDownloadBtn);
}

function showPrevPhoto() {
  if (displayedPhotos.length <= 1) return;
  currentLightboxIndex = (currentLightboxIndex - 1 + displayedPhotos.length) % displayedPhotos.length;
  updateLightboxContent();
}

function showNextPhoto() {
  if (displayedPhotos.length <= 1) return;
  currentLightboxIndex = (currentLightboxIndex + 1) % displayedPhotos.length;
  updateLightboxContent();
}

function closeLightboxModal() {
  lightbox.classList.add('hidden');
  document.body.style.overflow = '';
}

document.getElementById('prevPhotoBtn').onclick = (e) => { e.stopPropagation(); showPrevPhoto(); };
document.getElementById('nextPhotoBtn').onclick = (e) => { e.stopPropagation(); showNextPhoto(); };
document.getElementById('closeLightbox').onclick = closeLightboxModal;

lightbox.onclick = (e) => {
  if (e.target === lightbox || e.target === lightboxBody) {
    closeLightboxModal();
  }
};

// รองรับการกดปุ่มลูกศรซ้าย-ขวา และปุ่ม Esc บนคีย์บอร์ด
document.addEventListener('keydown', (e) => {
  if (lightbox.classList.contains('hidden')) return;
  if (e.key === 'ArrowLeft') showPrevPhoto();
  if (e.key === 'ArrowRight') showNextPhoto();
  if (e.key === 'Escape') closeLightboxModal();
});

// รองรับการปัดนิ้วซ้าย-ขวาบนมือถือ (Touch Swipe)
let touchStartX = 0;
lightboxBody.addEventListener('touchstart', (e) => {
  touchStartX = e.changedTouches[0].screenX;
}, { passive: true });

lightboxBody.addEventListener('touchend', (e) => {
  const touchEndX = e.changedTouches[0].screenX;
  const diff = touchStartX - touchEndX;
  if (Math.abs(diff) > 45) {
    if (diff > 0) showNextPhoto(); // ปัดซ้าย -> รูปถัดไป
    else showPrevPhoto();          // ปัดขวา -> รูปก่อนหน้า
  }
}, { passive: true });

/* ================= ระบบ AI Face Search ================= */
async function loadFaceModels() {
  try {
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
      faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODEL_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
    ]);
    modelsLoaded = true;
  } catch (err) {
    console.error('AI Load Error:', err);
  }
}

async function resizeImageFile(file, maxSize = 800) {
  return new Promise((resolve) => {
    const img = new Image();
    img.src = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let width = img.width;
      let height = img.height;
      if (width > height && width > maxSize) {
        height *= maxSize / width;
        width = maxSize;
      } else if (height > maxSize) {
        width *= maxSize / height;
        height = maxSize;
      }
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d').drawImage(img, 0, 0, width, height);
      resolve(canvas);
    };
  });
}

async function getPhotoDescriptors(photo) {
  if (faceDescriptorsCache.has(photo.id)) {
    return faceDescriptorsCache.get(photo.id);
  }

  const res = await fetch(`${API_URL}?action=getScanThumb&id=${photo.id}`);
  const data = await res.json();
  if (!data.base64) return [];

  const img = new Image();
  img.src = data.base64;
  await new Promise(resolve => img.onload = resolve);

  const detections = await faceapi
    .detectAllFaces(img, detectorOptions)
    .withFaceLandmarks(true)
    .withFaceDescriptors();

  const descriptors = detections.map(d => d.descriptor);
  faceDescriptorsCache.set(photo.id, descriptors);
  return descriptors;
}

faceUploadEl.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;

  if (!modelsLoaded) {
    alert('ระบบ AI กำลังเตรียมพร้อม รอสัก 2 วินาทีแล้วกดใหม่นะครับ');
    return;
  }

  statusBanner.classList.remove('hidden');
  previewFace.src = URL.createObjectURL(file);
  previewFace.classList.remove('hidden');
  statusText.innerText = 'กำลังวิเคราะห์โครงหน้าของคุณ...';

  try {
    const resizedCanvas = await resizeImageFile(file, 800);
    const queryDetection = await faceapi
      .detectSingleFace(resizedCanvas, detectorOptions)
      .withFaceLandmarks(true)
      .withFaceDescriptor();

    if (!queryDetection) {
      statusText.innerText = 'ไม่พบใบหน้าในรูปที่เลือก กรุณาอัปโหลดรูปที่เห็นใบหน้าชัดเจน';
      return;
    }

    // ขยายค่าความยืดหยุ่นเป็น 0.62 เพื่อรองรับภาพใส่แว่น/หมวก/แสงเงาต่างกัน
    const faceMatcher = new faceapi.FaceMatcher(queryDetection, 0.62);
    const matchedPhotos = [];
    const batchSize = 4;
    let processedCount = 0;

    for (let i = 0; i < allPhotos.length; i += batchSize) {
      const batch = allPhotos.slice(i, i + batchSize);
      
      await Promise.all(batch.map(async (photo) => {
        try {
          const descriptors = await getPhotoDescriptors(photo);
          const hasMatch = descriptors.some(desc => faceMatcher.findBestMatch(desc).label !== 'unknown');
          if (hasMatch) {
            matchedPhotos.push(photo);
          }
        } catch (err) {
          console.warn('Skip photo scan:', photo.name);
        } finally {
          processedCount++;
          statusText.innerText = `กำลังค้นหาภาพของคุณ... (${processedCount} / ${allPhotos.length})`;
        }
      }));
    }

    resetBtn.classList.remove('hidden');
    if (matchedPhotos.length > 0) {
      statusText.innerText = `ค้นพบภาพของคุณทั้งหมด ${matchedPhotos.length} ภาพ`;
      photoCounter.innerText = `แสดงผลการค้นหา ${matchedPhotos.length} ภาพ`;
      renderGallery(matchedPhotos);
    } else {
      statusText.innerText = 'ไม่พบภาพที่ตรงกับใบหน้าของคุณในอัลบั้มนี้';
      galleryEl.innerHTML = '';
    }

  } catch (err) {
    console.error(err);
    statusText.innerText = 'เกิดข้อผิดพลาดระหว่างการสแกนใบหน้า';
  }
});

resetBtn.addEventListener('click', () => {
  statusBanner.classList.add('hidden');
  resetBtn.classList.add('hidden');
  faceUploadEl.value = '';
  photoCounter.innerText = `ทั้งหมด ${allPhotos.length} ภาพ • แตะที่รูปเพื่อขยายหรือกดดาวน์โหลด`;
  renderGallery(allPhotos);
});

/* ================= ระบบบังคับเปิด Chrome / Safari เมื่อเปิดผ่าน IG/FB/LINE ================= */
(function forceExternalBrowserGate() {
  const ua = navigator.userAgent || navigator.vendor || window.opera;
  const isInApp = /FBAN|FBAV|Instagram|Line/i.test(ua);

  if (!isInApp) return;

  const isAndroid = /Android/i.test(ua);
  const currentUrl = window.location.href;
  const intentUrl = `intent://${currentUrl.replace(/^https?:\/\//, '')}#Intent;scheme=https;package=com.android.chrome;end`;

  if (isAndroid) {
    window.location.href = intentUrl;
  }

  const gate = document.createElement('div');
  gate.style.cssText = `
    position: fixed; inset: 0; z-index: 99999;
    background: rgba(253, 248, 249, 0.98); backdrop-filter: blur(12px);
    display: flex; flex-direction: column; justify-content: center; align-items: center;
    padding: 30px; text-align: center; font-family: 'Prompt', sans-serif; color: #2A2426;
  `;

  if (isAndroid) {
    gate.innerHTML = `
      <div style="max-width: 360px;">
        <div style="font-size: 3rem; margin-bottom: 12px;">🌸</div>
        <h2 style="font-size: 1.35rem; margin-bottom: 10px; color: #C8647D;">เปิดใน Chrome เพื่อดาวน์โหลดรูป</h2>
        <p style="font-size: 0.92rem; color: #7E7175; margin-bottom: 24px; line-height: 1.6;">
          แอปนี้ไม่รองรับการบันทึกรูปภาพลงเครื่อง กรุณากดปุ่มด้านล่างเพื่อเปิดอัลบั้มใน Google Chrome
        </p>
        <a href="${intentUrl}" style="
          display: inline-block; width: 100%; padding: 14px 24px;
          background: #2A2426; color: #FFF; border-radius: 100px;
          text-decoration: none; font-weight: 600; font-size: 1rem;
          box-shadow: 0 8px 20px rgba(42, 36, 38, 0.2);
          margin-bottom: 12px;
        ">เปิดใน Google Chrome</a>
        ${currentDriveUrl ? `<a href="${currentDriveUrl}" style="display: inline-block; font-size: 0.85rem; color: #C8647D; text-decoration: underline;">หรือเปิดโฟลเดอร์ Google Drive สำรอง</a>` : ''}
      </div>
    `;
  } else {
    gate.innerHTML = `
      <div style="position: absolute; top: 18px; right: 24px; font-size: 2.2rem; color: #C8647D; animation: bounce 1s infinite;">
        ↗️
      </div>
      <div style="max-width: 340px;">
        <div style="font-size: 3rem; margin-bottom: 12px;">🌸</div>
        <h2 style="font-size: 1.35rem; margin-bottom: 10px; color: #C8647D;">เปิดใน Safari เพื่อดาวน์โหลดรูป</h2>
        <p style="font-size: 0.95rem; color: #2A2426; margin-bottom: 16px; line-height: 1.6;">
1. แตะที่ปุ่ม <b>•••</b> มุมขวาบน<br>
2. เลือก <b>"เปิดในเบราว์เซอร์"</b> หรือ <b>"Open in Safari"</b>
        </p>
        ${currentDriveUrl ? `<a href="${currentDriveUrl}" style="display: inline-block; margin-top: 10px; font-size: 0.85rem; color: #C8647D; text-decoration: underline;">หรือเปิดโฟลเดอร์ Google Drive สำรอง</a>` : ''}
      </div>
      <style>
        @keyframes bounce {
          0%, 100% { transform: translate(0, 0); }
          50% { transform: translate(5px, -5px); }
        }
      </style>
    `;
  }

  document.body.appendChild(gate);
})();