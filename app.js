import { auth, db, storage } from './firebase-config.js';
import { ref, uploadBytes, getDownloadURL, uploadString } from "firebase/storage";
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  onAuthStateChanged, 
  signOut,
  GoogleAuthProvider,
  signInWithPopup
} from "firebase/auth";
import { 
  collection, 
  addDoc, 
  getDocs, 
  updateDoc, 
  deleteDoc, 
  doc, 
  onSnapshot,
  query,
  orderBy,
  where,
  setDoc,
  getDoc
} from "firebase/firestore";

let products = [];
let clients = [];
let orders = [];
let unsubscribeProducts = null;
let unsubscribeClients = null;
let unsubscribeOrders = null;

// Favorites & Currency
let favorites = JSON.parse(localStorage.getItem('scp_favorites') || '[]');
let currentCurrency = localStorage.getItem('scp_currency') || 'USD';
let bcvRate = parseFloat(localStorage.getItem('scp_bcv_rate') || '493.38');

// DOM Elements
const loginOverlay = document.getElementById('login-overlay');
const loginForm = document.getElementById('login-form');
const signupForm = document.getElementById('signup-form');
const authError = document.getElementById('auth-error');

document.addEventListener('DOMContentLoaded', () => {
  initAuth();
  initNavigation();
  initSearch();
  initFilterButtons();
  initProductSearch();

  // Header buttons
  document.getElementById('btn-add-product')?.addEventListener('click', openProductModal);
  
  // Auth switches
  document.getElementById('show-signup')?.addEventListener('click', (e) => {
    e.preventDefault();
    loginForm.style.display = 'none';
    signupForm.style.display = 'block';
  });
  
  document.getElementById('show-login')?.addEventListener('click', (e) => {
    e.preventDefault();
    signupForm.style.display = 'none';
    loginForm.style.display = 'block';
  });

  // Auth submissions
  loginForm.addEventListener('submit', handleLogin);
  signupForm.addEventListener('submit', handleSignup);
  
  // Google Login
  document.getElementById('google-login')?.addEventListener('click', handleGoogleLogin);
  
  // Hero Carousel
  initHeroCarousel();
  initSizeInventory();
  
  // Clients & Orders Inits
  initClientSearch();
  initOrderSearch();
  initOrderFilters();
  initCart();
  initFavorites();
  initCurrency();
});

/* ═══ HERO CAROUSEL ═══ */
function initHeroCarousel() {
  const prevBtn = document.getElementById('hero-prev');
  const nextBtn = document.getElementById('hero-next');
  let currentSlide = 0;
  let carouselInterval;

  // Carga inicial de imágenes dinámicas guardadas en Firebase
  loadDynamicHeroImages();

  function showSlide(index) {
    const slides = document.querySelectorAll('.carousel-slide');
    const dots = document.querySelectorAll('.hero-pagination .dot');
    
    if (slides.length === 0) return;

    // Normalizar el índice para el bucle infinito
    let targetIndex = (index + slides.length) % slides.length;

    // Aplicar clases de visibilidad
    slides.forEach((s, i) => {
      s.classList.toggle('active', i === targetIndex);
    });
    
    dots.forEach((d, i) => {
      if (d) d.classList.toggle('active', i === targetIndex);
    });

    currentSlide = targetIndex;
  }

  function nextSlide() { showSlide(currentSlide + 1); }
  function prevSlide() { showSlide(currentSlide - 1); }

  function startInterval() {
    if (carouselInterval) clearInterval(carouselInterval);
    carouselInterval = setInterval(nextSlide, 5000);
  }

  function resetInterval() {
    startInterval();
  }

  nextBtn?.addEventListener('click', () => { nextSlide(); resetInterval(); });
  prevBtn?.addEventListener('click', () => { prevSlide(); resetInterval(); });

  // Manual Hero Photo Upload (Versión Base64 - 100% Gratis sin Storage)
  const btnAddHero = document.getElementById('btn-add-hero');
  const heroFileInput = document.getElementById('hero-file-input');

  btnAddHero?.addEventListener('click', () => heroFileInput.click());

  heroFileInput?.addEventListener('change', async (e) => {
    const files = Array.from(e.target.files);
    for (const file of files) {
      const reader = new FileReader();
      reader.onload = async (event) => {
        try {
          let base64String = event.target.result;
          
          // Si la imagen es muy grande, intentar comprimirla usando un canvas
          if (base64String.length > 800000) { // aprox 800KB
             console.log("Comprimiendo imagen para protocolo Spark...");
             base64String = await compressImage(base64String);
          }

          // Guardar directamente en Firestore como texto
          await addDoc(collection(db, "hero_images"), {
            url: base64String,
            createdAt: new Date(),
            name: file.name
          });
          
          console.log("Imagen guardada y optimizada en Site-19");
        } catch (error) {
          console.error("Error al guardar en Firestore:", error);
          alert("Error crítico: El archivo es demasiado grande para el almacenamiento gratuito.");
        }
      };
      reader.readAsDataURL(file);
    }
  });

  // Función para comprimir imágenes Base64
  async function compressImage(base64Str) {
    return new Promise((resolve) => {
      const img = new Image();
      img.src = base64Str;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 1200;
        let width = img.width;
        let height = img.height;

        if (width > MAX_WIDTH) {
          height *= MAX_WIDTH / width;
          width = MAX_WIDTH;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        
        // Detectar si es PNG para mantener transparencia
        const mimeType = base64Str.split(';')[0].split(':')[1];
        const format = mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
        const quality = format === 'image/png' ? 1.0 : 0.7;
        
        resolve(canvas.toDataURL(format, quality));
      };
    });
  }

  // Eventos para puntos existentes
  document.querySelectorAll('.hero-pagination .dot').forEach((dot, idx) => {
    dot.addEventListener('click', () => { showSlide(idx); resetInterval(); });
  });

  // Escuchar navegación manual para puntos dinámicos
  window.addEventListener('heroNavigate', (e) => {
    showSlide(e.detail);
    resetInterval();
  });

  startInterval();
}

async function loadDynamicHeroImages() {
  const q = query(collection(db, "hero_images"), orderBy("createdAt", "asc"));
  const carouselTrack = document.querySelector('.carousel-track');
  const pagination = document.querySelector('.hero-pagination');

  onSnapshot(q, (snapshot) => {
    snapshot.docChanges().forEach((change) => {
      if (change.type === "added") {
        const data = change.doc.data();
        const allSlidesBefore = document.querySelectorAll('.carousel-slide');
        const isFirst = allSlidesBefore.length === 0;
        
        // Crear nueva diapositiva
        const slide = document.createElement('div');
        slide.className = `carousel-slide ${isFirst ? 'active' : ''}`;
        
        const img = document.createElement('img');
        img.src = data.url;
        img.alt = data.name || "SCP Gear";
        img.className = 'floating-product';
        
        slide.appendChild(img);
        carouselTrack.appendChild(slide);

        // Crear nuevo punto de paginación
        const dot = document.createElement('div');
        dot.className = `dot ${isFirst ? 'active' : ''}`;
        dot.addEventListener('click', () => {
          const allSlides = document.querySelectorAll('.carousel-slide');
          const idx = Array.from(allSlides).indexOf(slide);
          window.dispatchEvent(new CustomEvent('heroNavigate', { detail: idx }));
        });
        pagination.appendChild(dot);
      }
    });
  });
}



/* ═══ AUTHENTICATION & ROLES ═══ */
const ADMIN_EMAIL = 'leomc0208@gmail.com';
let userRole = 'client';

async function syncUserRole(user) {
  if (!user) return;
  
  const userRef = doc(db, "usuarios", user.uid);
  const userSnap = await getDoc(userRef);
  
  let role = 'client';
  // Force admin for the specific email
  if (user.email === ADMIN_EMAIL) role = 'admin';
  else if (userSnap.exists()) role = userSnap.data().role || 'client';
  
  userRole = role;
  
  // Update user profile in Firestore
  await setDoc(userRef, {
    name: user.displayName || user.email.split('@')[0],
    email: user.email,
    photoURL: user.photoURL || '',
    role: role,
    lastLogin: new Date().toISOString()
  }, { merge: true });
  
  applyRoleRestrictions();
}

function applyRoleRestrictions() {
  const isAdmin = userRole === 'admin';
  document.body.classList.toggle('is-admin', isAdmin);
  document.body.classList.toggle('is-client', !isAdmin);
  
  // Restricted menu items for Clients
  const adminMenuIds = [
    'nav-store', 'nav-orders', 'nav-transfers', 'nav-giftcards',
    'nav-clients', 'nav-marketing', 'nav-discounts', 'nav-content',
    'nav-markets', 'nav-reports', 'nav-settings'
  ];
  
  adminMenuIds.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = isAdmin ? 'flex' : (id === 'nav-store' ? 'flex' : 'none');
  });

  // Hide labels for restricted categories
  document.querySelectorAll('.nav-label').forEach(label => {
    const text = label.textContent.toLowerCase();
    if (text.includes('registros')) {
      label.style.display = isAdmin ? 'block' : 'none';
    } else if (text.includes('canales')) {
      label.style.display = 'block'; // Visible for both
    }
  });

  // Security redirect: If a non-admin is somehow on an admin page, send to Home
  if (!isAdmin) {
    const activeNav = document.querySelector('.nav-item.active');
    if (activeNav && adminMenuIds.includes(activeNav.id)) {
      document.getElementById('nav-home')?.click();
    }
  }
}

function initAuth() {
  onAuthStateChanged(auth, async (user) => {
    if (user) {
      console.log("Sesión iniciada:", user.email);
      await syncUserRole(user);
      
      document.body.classList.remove('auth-required');
      loginOverlay.classList.add('hidden');
      
      // Start syncs (Firestore rules should also protect this)
      startRealtimeSync();
      startClientsSync();
      startOrdersSync();
    } else {
      console.log("Sesión finalizada");
      document.body.classList.add('auth-required');
      loginOverlay.classList.remove('hidden');
      stopRealtimeSync();
      if (unsubscribeClients) unsubscribeClients();
      if (unsubscribeOrders) unsubscribeOrders();
    }
  });
}

async function handleLogin(e) {
  e.preventDefault();
  const btn = e.submitter || document.querySelector('#login-form button[type="submit"]');
  const originalText = btn ? btn.innerHTML : 'Validar Acceso';
  
  const email = document.getElementById('login-email').value;
  const pass = document.getElementById('login-password').value;
  
  authError.classList.add('hidden');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<i class="animate-spin w-4 h-4 border-2 border-white/20 border-t-white rounded-full" style="display:inline-block; border-radius:50%; margin-right:8px;"></i> Validando...`;
  }

  try {
    console.log("Intentando iniciar sesión para:", email);
    await signInWithEmailAndPassword(auth, email, pass);
    console.log("Login exitoso");
  } catch (err) {
    console.error("Error en login:", err.code, err.message);
    showAuthError("Acceso denegado: Credenciales no válidas.");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalText;
    }
  }
}

async function handleSignup(e) {
  e.preventDefault();
  const btn = e.submitter || document.querySelector('#signup-form button[type="submit"]');
  const originalText = btn ? btn.innerHTML : 'Solicitar Acceso';
  
  const email = document.getElementById('signup-email').value;
  const pass = document.getElementById('signup-password').value;
  const confirmPass = document.getElementById('signup-confirm-password').value;
  
  authError.classList.add('hidden');

  if (pass !== confirmPass) {
    showAuthError("Los códigos de seguridad no coinciden.");
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `Solicitando...`;
  }

  try {
    await createUserWithEmailAndPassword(auth, email, pass);
  } catch (err) {
    console.error("Error en registro:", err);
    showAuthError("Error en el registro: " + err.message);
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalText;
    }
  }
}

async function handleGoogleLogin() {
  const provider = new GoogleAuthProvider();
  try {
    await signInWithPopup(auth, provider);
  } catch (err) {
    showAuthError("Error al autenticar con Google.");
  }
}

function showAuthError(msg) {
  authError.textContent = msg;
  authError.classList.remove('hidden');
  authError.classList.add('animate-shake'); // Opcional: efecto visual
}

// Global logout (can be linked to a button if needed)
window.logoutAgent = () => signOut(auth);

/* ═══ FIRESTORE DATA ═══ */
function startRealtimeSync() {
  const q = query(collection(db, "products"), orderBy("createdAt", "desc"));
  
  unsubscribeProducts = onSnapshot(q, (snapshot) => {
    products = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    renderProducts(currentFilter, document.getElementById('product-search')?.value || '');
  });
}



function stopRealtimeSync() {
  if (unsubscribeProducts) unsubscribeProducts();
}

/* ═══ RENDER ═══ */
function renderProducts(filter = 'Todos', searchQuery = '') {
  const section = document.querySelector('[data-page="products"]');
  if (!section || (!section.classList.contains('active') && !document.body.classList.contains('auth-required'))) return;
  
  const grid = document.getElementById('products-grid');
  const emptyState = document.getElementById('products-empty');
  const gridContainer = document.getElementById('grid-container');
  const tableInfo = document.getElementById('table-info');

  if (!grid) return;

  const safeSetDisplay = (el, val) => { if(el) el.style.display = val; };
  const safeSetText = (el, val) => { if(el) el.textContent = val; };

  let filtered = products;
  if (filter !== 'Todos') {
    filtered = filtered.filter(p => p.status === filter);
  }
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    filtered = filtered.filter(p =>
      p.name.toLowerCase().includes(q) ||
      (p.sizes && p.sizes.toLowerCase().includes(q))
    );
  }

  if (products.length === 0) {
    safeSetDisplay(emptyState, '');
    safeSetDisplay(gridContainer, 'none');
  } else {
    safeSetDisplay(emptyState, 'none');
    safeSetDisplay(gridContainer, '');
  }

  grid.innerHTML = '';
  filtered.forEach(p => {
    const stockClass = p.stock === 0 ? 'out' : p.stock <= 5 ? 'low' : 'in';
    const statusClass = p.status === 'Activo' ? 'active' : p.status === 'Borrador' ? 'draft' : 'archived';

    const card = document.createElement('div');
    card.className = 'product-card';
    card.dataset.id = p.id;
    const sizes = p.sizes || { S: 0, M: 0, L: 0, XL: 0 };
    let sizesHtml = '';
    Object.entries(sizes).forEach(([size, qty]) => {
      const isOut = qty <= 0;
      sizesHtml += `
        <div class="card-size-row ${isOut ? 'out' : ''}">
          <span class="size-name">${size}</span>
          <div class="size-controls">
            <button class="size-qty-btn minus" data-size="${size}" ${isOut ? 'disabled' : ''}>-</button>
            <span class="size-qty-display" data-size="${size}">0</span>
            <button class="size-qty-btn plus" data-size="${size}" ${isOut ? 'disabled' : ''}>+</button>
          </div>
        </div>
      `;
    });

    card.innerHTML = `
      <div class="card-image-wrapper">
        <div class="card-badges">
          <span class="status-badge ${statusClass}">${escHtml(p.status)}</span>
        </div>
        <div class="card-actions-overlay admin-only">
          <button class="btn-card-action edit" data-id="${p.id}" title="Editar">
            <i data-lucide="edit-3" class="w-4 h-4"></i>
          </button>
          <button class="btn-card-action delete" data-id="${p.id}" title="Eliminar">
            <i data-lucide="trash-2" class="w-4 h-4"></i>
          </button>
        </div>
        ${p.image ? `<img src="${p.image}" alt="Product" class="lightbox-trigger" data-img="${p.image}">` : `<div style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; background: rgba(255,255,255,0.05); color: rgba(255,255,255,0.1); font-size:4rem;">📦</div>`}
        <button class="btn-fav client-only ${favorites.includes(p.id) ? 'active' : ''}" data-id="${p.id}" title="Favorito">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="${favorites.includes(p.id) ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
        </button>
      </div>
      <div class="card-body">
        <span class="card-category">${escHtml(p.category || 'Sin categoría')}</span>
        <h3 class="card-name">${escHtml(p.name)}</h3>
        <div class="card-price">${formatPrice(p.price)}</div>
        
        <div class="card-quick-buy client-only" onclick="event.stopPropagation()">
          <div class="card-size-selector-v2">
            ${sizesHtml}
          </div>
          <button class="btn-quick-add-v2" title="Añadir todo al carrito">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="21" r="1"></circle><circle cx="20" cy="21" r="1"></circle><path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"></path></svg>
            Añadir
          </button>
        </div>
      </div>
      <div class="card-footer">
        <div class="card-meta">
          <span class="card-stock ${stockClass}">${p.stock} en stock</span>
          <span class="card-vendor">${escHtml(p.vendor || 'Fundación SCP')}</span>
        </div>
      </div>
    `;
    
    const cardQuantities = { S: 0, M: 0, L: 0, XL: 0 };
    
    card.querySelectorAll('.size-qty-btn').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const size = btn.dataset.size;
        const isPlus = btn.classList.contains('plus');
        const display = card.querySelector(`.size-qty-display[data-size="${size}"]`);
        
        if (isPlus) {
          if (cardQuantities[size] < (sizes[size] || 0)) {
            cardQuantities[size]++;
          } else {
            alert(`No hay más stock disponible para la talla ${size}`);
          }
        } else {
          if (cardQuantities[size] > 0) {
            cardQuantities[size]--;
          }
        }
        display.textContent = cardQuantities[size];
        
        // Highlight active size row
        const row = btn.closest('.card-size-row');
        row.classList.toggle('has-qty', cardQuantities[size] > 0);
      };
    });

    const quickAddBtn = card.querySelector('.btn-quick-add-v2');
    if (quickAddBtn) {
      quickAddBtn.onclick = (e) => {
        e.stopPropagation();
        const itemsToAdd = Object.entries(cardQuantities).filter(([sz, qty]) => qty > 0);
        
        if (itemsToAdd.length === 0) {
          alert('Selecciona cantidades para al menos una talla');
          return;
        }
        
        itemsToAdd.forEach(([size, qty]) => {
          for (let i = 0; i < qty; i++) {
            addItemToCart(p, size);
          }
        });
        
        // Reset counters
        Object.keys(cardQuantities).forEach(sz => {
          cardQuantities[sz] = 0;
          const disp = card.querySelector(`.size-qty-display[data-size="${sz}"]`);
          if (disp) disp.textContent = 0;
          const row = card.querySelector(`.card-size-row:has(.size-qty-display[data-size="${sz}"])`);
          if (row) row.classList.remove('has-qty');
        });
      };
    }
    
    // Attach event listeners
    card.querySelector('.delete').onclick = (e) => { e.stopPropagation(); deleteProduct(p.id); };
    card.querySelector('.edit').onclick = (e) => { e.stopPropagation(); editProduct(p.id); };
    
    // Lightbox trigger for image
    const imgTrigger = card.querySelector('.lightbox-trigger');
    if (imgTrigger) {
      imgTrigger.onclick = (e) => {
        e.stopPropagation();
        openLightbox(p.image);
      };
    }

    // Favorite button
    const favBtn = card.querySelector('.btn-fav');
    if (favBtn) {
      favBtn.onclick = (e) => {
        e.stopPropagation();
        toggleFavorite(p.id);
      };
    }

    card.onclick = () => viewProductDetail(p.id);
    
    grid.appendChild(card);
  });

  // Re-initialize Lucide icons for the new cards
  if (window.lucide) {
    window.lucide.createIcons({ root: grid });
  }

  safeSetText(tableInfo, `Mostrando ${filtered.length} de ${products.length} productos`);
}

/* ═══ IMAGE HANDLING ═══ */
let currentImagesData = [];

window.handleImageUpload = (e) => {
  const files = Array.from(e.target.files || e.dataTransfer.files);
  if (!files || files.length === 0) return;

  const validFiles = files.filter(f => f.type.startsWith('image/'));

  const compressPromises = validFiles.map(file => {
    return new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          
          // Redimensionar inteligentemente (Máx 500px para ahorrar espacio masivo)
          const MAX_SIZE = 500;
          if (width > height && width > MAX_SIZE) {
            height *= MAX_SIZE / width;
            width = MAX_SIZE;
          } else if (height > MAX_SIZE) {
            width *= MAX_SIZE / height;
            height = MAX_SIZE;
          } else if (width > MAX_SIZE) {
             height *= MAX_SIZE / width;
             width = MAX_SIZE;
          }
          
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          
          // Comprimir a WEBP con 50% de calidad (extremadamente ligero, ~20-30KB)
          const dataUrl = canvas.toDataURL('image/webp', 0.5);
          resolve(dataUrl);
        };
        img.src = event.target.result;
      };
      reader.readAsDataURL(file);
    });
  });

  Promise.all(compressPromises).then(results => {
    currentImagesData = [...currentImagesData, ...results];
    
    // Check total size safely (approximate base64 size)
    const totalSize = currentImagesData.reduce((acc, str) => acc + str.length, 0);
    if (totalSize > 900000) {
      alert('⚠️ Advertencia: Has agregado demasiadas imágenes o imágenes muy complejas y podrías superar el límite de la base de datos. Intenta eliminar algunas si da error al guardar.');
    }
    
    renderImagePreviews();
  });
};

function renderImagePreviews() {
  const container = document.getElementById('image-preview-container');
  const placeholder = document.getElementById('upload-placeholder');
  
  if (currentImagesData.length > 0) {
    placeholder.style.display = 'none';
  } else {
    placeholder.style.display = 'block';
  }

  if (container) {
    container.innerHTML = '';
    currentImagesData.forEach((src, idx) => {
      const div = document.createElement('div');
      div.style.cssText = 'position:relative; width:80px; height:80px; border-radius:8px; overflow:hidden; border:1px solid rgba(255,255,255,0.1); background:#000;';
      div.innerHTML = `
        <img src="${src}" style="width:100%; height:100%; object-fit:cover;">
        <button type="button" onclick="removeImage(${idx})" style="position:absolute; top:4px; right:4px; background:rgba(0,0,0,0.7); color:#fff; border:none; border-radius:50%; width:20px; height:20px; display:flex; align-items:center; justify-content:center; cursor:pointer; font-size:12px;">✕</button>
      `;
      container.appendChild(div);
    });
  }
}

window.removeImage = (idx) => {
  currentImagesData.splice(idx, 1);
  renderImagePreviews();
};

// Drag & Drop
const zone = document.getElementById('image-upload-zone');
if (zone) {
  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('dragover'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('dragover');
    window.handleImageUpload(e);
  });
}

/* ═══ MODAL & SAVE ═══ */
let editingProductId = null;

window.openProductModal = () => {
  editingProductId = null;
  document.querySelector('.modal-title').textContent = 'Agregar Producto';
  document.getElementById('product-modal').classList.add('open');
  document.getElementById('product-form').reset();
  document.querySelectorAll('.size-qty').forEach(i => i.value = 0);
  currentImagesData = [];
  renderImagePreviews();
  setTimeout(() => document.getElementById('f-name').focus(), 200);
};

window.closeProductModal = () => {
  document.getElementById('product-modal').classList.remove('open');
};

function editProduct(id) {
  const p = products.find(item => item.id === id);
  if (!p) return;

  editingProductId = id;
  document.querySelector('.modal-title').textContent = 'Editar Producto';
  document.getElementById('product-modal').classList.add('open');
  
  document.getElementById('f-name').value = p.name;
  
  const sizesData = p.sizes || { S: 0, M: 0, L: 0, XL: 0 };
  document.querySelectorAll('.size-qty').forEach(i => {
    i.value = sizesData[i.dataset.size] || 0;
  });

  document.getElementById('f-price').value = p.price;
  document.getElementById('f-stock').value = p.stock;
  document.getElementById('f-status').value = p.status;
  document.getElementById('f-category').value = p.category || '';
  document.getElementById('f-vendor').value = p.vendor || '';
  
  currentImagesData = p.images && p.images.length > 0 ? [...p.images] : (p.image ? [p.image] : []);
  renderImagePreviews();

  setTimeout(() => document.getElementById('f-name').focus(), 200);
}

window.saveProduct = async (e) => {
  e.preventDefault();
  const btn = e.submitter || document.querySelector('#product-form button[type="submit"]');
  const originalText = btn ? btn.innerHTML : 'Guardar producto';
  
  if (btn) {
    btn.innerHTML = '<i class="animate-spin w-4 h-4 border-2 border-white/20 border-t-white rounded-full inline-block mr-2"></i>Guardando...';
    btn.disabled = true;
  }
  
  try {
    const finalImages = currentImagesData; // Imágenes ya están comprimidas ultraligeras

    const sizesData = {};
    document.querySelectorAll('.size-qty').forEach(i => {
      sizesData[i.dataset.size] = parseInt(i.value) || 0;
    });

    const productData = {
      name: document.getElementById('f-name').value.trim(),
      sizes: sizesData,
      price: parseFloat(document.getElementById('f-price').value) || 0,
      stock: parseInt(document.getElementById('f-stock').value) || 0,
      status: document.getElementById('f-status').value,
      category: document.getElementById('f-category').value.trim(),
      vendor: document.getElementById('f-vendor').value.trim(),
      image: finalImages.length > 0 ? finalImages[0] : '',
      images: finalImages,
      updatedAt: new Date().toISOString()
    };

    if (editingProductId) {
      await updateDoc(doc(db, "products", editingProductId), productData);
    } else {
      productData.createdAt = new Date().toISOString();
      await addDoc(collection(db, "products"), productData);
    }
    window.closeProductModal();
  } catch (err) {
    console.error("Error guardando producto:", err);
    alert("Error al guardar en la base de datos de la Fundación: " + err.message);
  } finally {
    if (btn) {
      btn.innerHTML = originalText;
      btn.disabled = false;
    }
  }
};

/* ═══ DELETE PRODUCT ═══ */
async function deleteProduct(id) {
  const product = products.find(p => p.id === id);
  if (!product) return;
  
  if (!confirm(`¿Estás seguro de eliminar "${product.name}"?\nEsta acción es irreversible.`)) return;
  
  try {
    await deleteDoc(doc(db, "products", id));
  } catch (err) {
    console.error("Error eliminando producto:", err);
  }
}

/* ═══ NAVIGATION ═══ */
const PAGE_MAP = { 
  'nav-home': 'home', 
  'nav-products': 'products',
  'nav-store': 'products',
  'nav-orders': 'orders',
  'nav-clients': 'clients',
  'nav-profile': 'profile',
  'nav-favorites': 'favorites',
  'nav-support': 'support',
  'nav-currency': 'currency',
  'nav-transfers': 'transfers'
};

function initNavigation() {
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', e => {
      e.preventDefault();
      document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
      item.classList.add('active');
      const pageId = PAGE_MAP[item.id];
      if (pageId) {
        const sections = document.querySelectorAll('.page-section');
        sections.forEach(p => p.classList.remove('active'));
        
        const target = document.querySelector(`[data-page="${pageId}"]`);
        if (target) {
          requestAnimationFrame(() => {
            target.classList.add('active');
            
            // Trigger specific renders if needed
            if (pageId === 'products') renderProducts();
            if (pageId === 'clients') renderClients();
            if (pageId === 'orders') renderOrders();
            if (pageId === 'profile') renderProfile();
            if (pageId === 'favorites') renderFavorites();
            if (pageId === 'transfers') loadPagoMovilData();
          });
        }
      }
    });
  });
}

/* ═══ GLOBAL SEARCH ═══ */
function initSearch() {
  document.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
      e.preventDefault();
      document.querySelector('.search-bar input')?.focus();
    }
  });
}

/* ═══ FILTER BUTTONS ═══ */
let currentFilter = 'Todos';

function initFilterButtons() {
  document.querySelectorAll('.toolbar-filters').forEach(group => {
    group.querySelectorAll('.filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        group.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        currentFilter = btn.textContent.trim();
        renderProducts(currentFilter, document.getElementById('product-search')?.value || '');
      });
    });
  });
}

/* ═══ SIZE INVENTORY AUTO-CALC ═══ */
function initSizeInventory() {
  const modal = document.getElementById('product-modal');
  if (!modal) return;

  modal.addEventListener('input', (e) => {
    if (e.target.classList.contains('size-qty')) {
      const sizeInputs = document.querySelectorAll('.size-qty');
      const stockField = document.getElementById('f-stock');
      let total = 0;
      sizeInputs.forEach(i => total += (parseInt(i.value) || 0));
      stockField.value = total;
    }
  });
}

/* ═══ PRODUCT SEARCH ═══ */
function initProductSearch() {
  const input = document.getElementById('product-search');
  if (!input) return;
  input.addEventListener('input', () => {
    renderProducts(currentFilter, input.value.trim());
  });
}

// Global modal handling
document.addEventListener('click', e => {
  const modal = document.getElementById('product-modal');
  if (e.target === modal) window.closeProductModal();
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    window.closeProductModal();
    window.closeOrderDrawer();
  }
});

/* ═══════════════════════════════════════════════
   CART & CLIENT PRODUCT DETAIL MODULE
   ═══════════════════════════════════════════════ */

let cart = [];
let selectedSize = null;
let detailProduct = null;

function initCart() {
  const cartBtn = document.getElementById('nav-cart');
  if (cartBtn) {
    cartBtn.addEventListener('click', (e) => {
      e.preventDefault();
      openCartDrawer();
    });
  }
}

function viewProductDetail(productId) {
  console.log("Abriendo detalle de producto:", productId);
  const p = products.find(prod => prod.id === productId);
  if (!p) {
    console.error("Producto no encontrado:", productId);
    return;
  }

  detailProduct = p;
  selectedSize = null;
  
  const modal = document.getElementById('client-product-modal');
  if (!modal) {
    console.error("Modal 'client-product-modal' no encontrado");
    return;
  }

  // Populate data
  const catEl = document.getElementById('detail-category');
  const priceEl = document.getElementById('detail-price');
  const stockEl = document.getElementById('detail-stock');
  
  if (catEl) catEl.textContent = p.category || 'Sin categoría';
  if (nameEl) nameEl.textContent = p.name;
  if (priceEl) priceEl.textContent = `$${Number(p.price).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
  if (stockEl) {
    stockEl.textContent = `${p.stock} unidades disponibles`;
    stockEl.style.color = p.stock <= 0 ? '#ef4444' : p.stock < 10 ? '#f59e0b' : '#22c55e';
    stockEl.style.fontWeight = '600';
    stockEl.style.fontSize = '0.85rem';
    stockEl.style.marginBottom = '20px';
  }
  
  const imgContainer = document.getElementById('detail-image-container');
  if (imgContainer) {
    const images = p.images && p.images.length > 0 ? p.images : (p.image ? [p.image] : []);
    if (images.length === 0) {
      imgContainer.innerHTML = `<div style="font-size:5rem;">📦</div>`;
    } else {
      let html = `<div style="position:relative; width:100%; height:100%;">
                    <img id="detail-main-img" src="${images[0]}" alt="" style="width:100%; height:100%; object-fit:cover; border-radius:16px;">
                  </div>`;
      
      // Si hay más de una imagen, agregamos miniaturas
      if (images.length > 1) {
        html += `<div style="display:flex; gap:8px; margin-top:10px; overflow-x:auto; padding-bottom:4px;">`;
        images.forEach((imgSrc) => {
          html += `<img src="${imgSrc}" class="detail-thumb" onclick="document.getElementById('detail-main-img').src='${imgSrc}'" style="width:50px; height:50px; object-fit:cover; border-radius:8px; cursor:pointer; border:2px solid transparent; hover:border-[#7B2FF7]; transition:0.2s;" onmouseover="this.style.borderColor='#7B2FF7'" onmouseout="this.style.borderColor='transparent'">`;
        });
        html += `</div>`;
      }
      imgContainer.innerHTML = html;
      imgContainer.style.flexDirection = 'column';
    }
  }
  
  const sizeGrid = document.getElementById('detail-size-options');
  if (sizeGrid) {
    sizeGrid.innerHTML = '';
    const sizes = p.sizes || { S:0, M:0, L:0, XL:0 };
    
    Object.entries(sizes).forEach(([size, qty]) => {
      const btn = document.createElement('button');
      btn.className = 'size-btn';
      btn.textContent = size;
      if (qty <= 0) btn.disabled = true;
      
      btn.onclick = () => {
        document.querySelectorAll('.size-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        selectedSize = size;
      };
      sizeGrid.appendChild(btn);
    });
  }

  const addToCartBtn = document.getElementById('btn-add-to-cart');
  if (addToCartBtn) {
    addToCartBtn.onclick = () => {
      if (!selectedSize) {
        alert('Por favor selecciona una talla.');
        return;
      }
      addItemToCart(p, selectedSize);
      closeClientProductModal();
    };
  }

  modal.classList.add('open');
  console.log("Modal abierto con éxito");
}

window.closeClientProductModal = () => {
  document.getElementById('client-product-modal')?.classList.remove('open');
};

function addItemToCart(product, size) {
  const existing = cart.find(item => item.id === product.id && item.size === size);
  if (existing) {
    existing.qty++;
  } else {
    cart.push({
      id: product.id,
      name: product.name,
      price: product.price,
      image: product.image,
      size: size,
      qty: 1
    });
  }
  updateCartUI();
  openCartDrawer();
}

function updateCartUI() {
  const badge = document.getElementById('cart-badge');
  const count = cart.reduce((acc, item) => acc + item.qty, 0);
  
  if (badge) {
    badge.textContent = count;
    badge.style.display = count > 0 ? 'flex' : 'none';
  }
  renderCartItems();
}

function renderCartItems() {
  const container = document.getElementById('cart-items-container');
  const empty = document.getElementById('cart-empty-state');
  const summary = document.getElementById('cart-summary');
  
  if (!container) return;

  const paymentDiv = document.getElementById('cart-payment');
  if (paymentDiv) paymentDiv.style.display = 'none';

  if (cart.length === 0) {
    container.innerHTML = '';
    empty.style.display = 'block';
    summary.style.display = 'none';
    return;
  }

  empty.style.display = 'none';
  summary.style.display = 'block';
  
  container.innerHTML = '';
  let subtotal = 0;

  cart.forEach((item, index) => {
    const itemTotal = item.price * item.qty;
    subtotal += itemTotal;
    
    const div = document.createElement('div');
    div.className = 'cart-item';
    div.innerHTML = `
      <div class="cart-item-thumb">
        ${item.image ? `<img src="${item.image}" alt="">` : '📦'}
      </div>
      <div class="cart-item-info">
        <div class="name">${escHtml(item.name)}</div>
        <div class="meta">Talla: ${item.size} · Cant: ${item.qty}</div>
      </div>
      <div class="cart-item-right">
        <div class="cart-item-price">${formatPrice(itemTotal)}</div>
        <button class="btn-remove-cart" onclick="removeFromCart(${index})" title="Eliminar">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path></svg>
        </button>
      </div>
    `;
    container.appendChild(div);
  });

  document.getElementById('cart-subtotal').textContent = formatPrice(subtotal);
  document.getElementById('cart-total').textContent = formatPrice(subtotal);
}

window.removeFromCart = (index) => {
  cart.splice(index, 1);
  updateCartUI();
};

window.openCartDrawer = () => {
  document.getElementById('cart-drawer')?.classList.add('open');
};

window.closeCartDrawer = () => {
  document.getElementById('cart-drawer')?.classList.remove('open');
};

async function checkout() {
  if (!auth.currentUser) {
    alert('Debes iniciar sesión para finalizar la compra.');
    return;
  }

  const btn = document.getElementById('btn-checkout');
  if(btn) {
    btn.innerHTML = '<i class="animate-spin w-4 h-4 border-2 border-white/20 border-t-white rounded-full inline-block mr-2"></i>Procesando...';
    btn.disabled = true;
  }

  const total = cart.reduce((acc, item) => acc + (item.price * item.qty), 0);
  
  const orderData = {
    clientId: auth.currentUser.uid,
    clientName: auth.currentUser.displayName || auth.currentUser.email.split('@')[0],
    clientEmail: auth.currentUser.email,
    items: cart,
    total: total,
    status: 'Pendiente',
    createdAt: new Date().toISOString()
  };

  try {
    const docRef = await addDoc(collection(db, "orders"), orderData);
    const orderId = docRef.id;
    
    // Clear cart memory
    cart = [];
    const badge = document.getElementById('cart-badge');
    if(badge) badge.style.display = 'none';

    // Show Payment Screen
    showPaymentScreen(orderId, total);

  } catch (err) {
    console.error("Error al procesar pedido:", err);
    alert('Error al procesar el pedido. Intenta de nuevo.');
    if(btn) {
      btn.innerHTML = 'Finalizar Compra';
      btn.disabled = false;
    }
  }
}
window.checkout = checkout;

async function showPaymentScreen(orderId, totalUSD) {
  document.getElementById('cart-items-container').style.display = 'none';
  document.getElementById('cart-summary').style.display = 'none';
  document.getElementById('cart-empty-state').style.display = 'none';
  
  const paymentDiv = document.getElementById('cart-payment');
  paymentDiv.style.display = 'block';
  
  paymentDiv.innerHTML = '<div style="text-align:center; padding: 20px;"><i class="animate-spin w-6 h-6 border-2 border-[#7B2FF7]/20 border-t-[#7B2FF7] rounded-full inline-block"></i><p style="color:var(--text-secondary); margin-top:10px; font-size:0.85rem;">Cargando métodos de pago...</p></div>';

  try {
    let pmHtml = `
      <div style="text-align:center; margin-bottom:15px;">
        <div style="width:48px; height:48px; background:rgba(37, 211, 102, 0.15); border-radius:12px; display:flex; align-items:center; justify-content:center; color:#25D366; margin: 0 auto 10px;">
          <i data-lucide="check-circle" class="w-6 h-6"></i>
        </div>
        <h3 style="color:#fff; font-size:1.1rem; font-weight:700;">¡Orden #${orderId.substring(0,6).toUpperCase()} Registrada!</h3>
        <p style="color:var(--text-secondary); font-size:0.85rem; margin-top:4px;">Por favor realiza el pago móvil y repórtalo para validarlo.</p>
      </div>
    `;

    // Fetch pagomovil data
    let adminPhone = '584120000000'; // Default
    const snap = await getDoc(doc(db, 'config', 'pagomovil'));
    if (snap.exists() && snap.data().cuentas && snap.data().cuentas.length > 0) {
      const cuentas = snap.data().cuentas;
      adminPhone = cuentas[0].telefono.replace(/[^0-9]/g, ''); // Extract numbers for whatsapp
      if(adminPhone.startsWith('0')) adminPhone = '58' + adminPhone.substring(1);
      
      pmHtml += `<div style="max-height: 200px; overflow-y:auto; padding-right:5px;">`;
      cuentas.forEach((pm, idx) => {
        pmHtml += `
          <div style="background:rgba(255,255,255,0.03); border:1px solid rgba(255,255,255,0.05); padding:12px 16px; border-radius:12px; margin-bottom:10px; font-size:0.85rem;">
            <div style="color:var(--purple-light); font-weight:700; margin-bottom:6px; font-size:0.9rem;">🏦 ${pm.banco}</div>
            <div style="color:var(--text-secondary); margin-bottom:2px;">Cédula: <span style="color:#fff;">${pm.tipoCedula}-${pm.cedula}</span></div>
            <div style="color:var(--text-secondary);">Teléfono: <span style="color:#fff;">${pm.telefono}</span></div>
          </div>
        `;
      });
      pmHtml += `</div>`;
    } else {
      pmHtml += `<div style="padding:15px; background:rgba(255,0,0,0.1); border-radius:12px; color:#ffb3b3; text-align:center; font-size:0.85rem;">No hay datos de pago móvil configurados.</div>`;
    }
    
    // Calculate total in Bs
    const totalBs = (totalUSD * bcvRate).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    
    pmHtml += `
      <div style="margin: 20px 0; padding:16px; background:rgba(139, 92, 246, 0.1); border-radius:12px; text-align:center;">
        <div style="color:var(--text-secondary); font-size:0.75rem; text-transform:uppercase; font-weight:700; letter-spacing:1px; margin-bottom:4px;">Total a Transferir</div>
        <div style="color:#fff; font-size: 1.5rem; font-weight:800;">Bs. ${totalBs}</div>
        <div style="color:var(--purple-light); font-size: 0.85rem; margin-top:2px;">($${totalUSD.toFixed(2)} USD)</div>
      </div>
    `;

    pmHtml += `
      <button class="btn-filled full" style="background:#25D366; color:#000; font-weight:700; padding:16px;" onclick="reportPayment('${orderId}', ${totalUSD}, '${adminPhone}')">
        <i data-lucide="message-circle" class="w-5 h-5 inline mr-2"></i> ¡Ya pagué! Reportar
      </button>
      <button class="btn-outline full mt-3" onclick="closeCartDrawer(); updateCartUI();" style="border-color:transparent; color:var(--text-secondary);">Cerrar</button>
    `;

    paymentDiv.innerHTML = pmHtml;
    if (window.lucide) window.lucide.createIcons();

  } catch(err) {
    console.error("Error loading payment data:", err);
    paymentDiv.innerHTML = '<div style="color:red; text-align:center;">Error al cargar datos de pago.</div>';
  }
}

window.reportPayment = (orderId, totalUSD, phone) => {
  const shortId = orderId.substring(0,6).toUpperCase();
  const text = `¡Hola! Acabo de realizar el pago de mi orden.\n\n*ID de Orden:* #${shortId}\n*Monto:* $${totalUSD}\n\nAdjunto el comprobante de pago móvil.`;
  const url = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank');
  closeCartDrawer();
  updateCartUI(); // Reset cart UI to empty
};

/* ═══════════════════════════════════════════════
   CLIENTS MODULE
   ═══════════════════════════════════════════════ */

function startClientsSync() {
  const q = query(collection(db, "usuarios"), orderBy("createdAt", "desc"));
  
  unsubscribeClients = onSnapshot(q, (snapshot) => {
    clients = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    renderClients();
  }, (err) => {
    console.warn("Clients collection not found or empty, showing empty state.", err.code);
    clients = [];
    renderClients();
  });
}

function renderClients(searchQuery = '') {
  const section = document.querySelector('[data-page="clients"]');
  if (!section || !section.classList.contains('active')) return;

  const tbody = document.getElementById('clients-tbody');
  const empty = document.getElementById('clients-empty');
  const countEl = document.getElementById('clients-count');
  const table = document.getElementById('clients-table');
  if (!tbody) return;

  let filtered = clients;
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    filtered = filtered.filter(c =>
      (c.name && c.name.toLowerCase().includes(q)) ||
      (c.email && c.email.toLowerCase().includes(q))
    );
  }

  if (filtered.length === 0) {
    if (table) table.style.display = 'none';
    if (empty) empty.style.display = 'block';
  } else {
    if (table) table.style.display = '';
    if (empty) empty.style.display = 'none';
  }

  if (countEl) countEl.textContent = `${filtered.length} cliente${filtered.length !== 1 ? 's' : ''}`;

  tbody.innerHTML = '';
  filtered.forEach(c => {
    const initials = getInitials(c.name || c.email || '?');
    const orderCount = orders.filter(o => o.clientId === c.id || o.clientEmail === c.email).length;
    const createdDate = c.createdAt ? formatDate(c.createdAt) : '—';

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>
        <div class="client-cell">
          <div class="client-avatar">
            ${c.photoURL ? `<img src="${escHtml(c.photoURL)}" alt="">` : initials}
          </div>
          <div class="client-info">
            <span class="name">${escHtml(c.name || c.displayName || 'Sin nombre')}</span>
            <span class="uid">${c.id.substring(0, 8)}...</span>
          </div>
        </div>
      </td>
      <td>${escHtml(c.email || '—')}</td>
      <td>${createdDate}</td>
      <td><span style="font-weight:700;">${orderCount}</span></td>
      <td><button class="btn-table-action" data-client-id="${c.id}">Historial</button></td>
    `;

    const btn = tr.querySelector('.btn-table-action');
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      viewClientHistory(c.id);
    });

    tbody.appendChild(tr);
  });
  if (window.lucide) window.lucide.createIcons({ root: tbody });
}

function viewClientHistory(clientId) {
  const client = clients.find(c => c.id === clientId);
  if (!client) return;

  // Switch to orders page filtered by this client
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById('nav-orders')?.classList.add('active');
  document.querySelectorAll('.page-section').forEach(p => p.classList.remove('active'));
  const ordersPage = document.querySelector('[data-page="orders"]');
  if (ordersPage) ordersPage.classList.add('active');

  // Filter orders for this client
  renderOrders('Todas', '', clientId);
}

function initClientSearch() {
  const input = document.getElementById('client-search');
  if (!input) return;
  input.addEventListener('input', () => {
    renderClients(input.value.trim());
  });
}

/* ═══════════════════════════════════════════════
   ORDERS MODULE
   ═══════════════════════════════════════════════ */

function startOrdersSync() {
  const q = query(collection(db, "orders"), orderBy("createdAt", "desc"));
  
  unsubscribeOrders = onSnapshot(q, (snapshot) => {
    orders = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    updateOrdersBadge();
    renderOrders();
    // Re-render clients to update order counts
    renderClients(document.getElementById('client-search')?.value || '');
  }, (err) => {
    console.warn("Orders collection not found or empty, showing empty state.", err.code);
    orders = [];
    updateOrdersBadge();
    renderOrders();
  });
}

function updateOrdersBadge() {
  const badge = document.getElementById('orders-badge');
  if (!badge) return;
  // Contamos solo las órdenes pendientes para la notificación
  const pendingCount = orders.filter(o => !o.status || o.status === 'Pendiente').length;
  badge.textContent = pendingCount;
  badge.style.display = pendingCount > 0 ? 'flex' : 'none';
}

let currentOrderFilter = 'Todas';

function renderOrders(filter = 'Todas', searchQuery = '', clientIdFilter = null) {
  const section = document.querySelector('[data-page="orders"]');
  if (!section || !section.classList.contains('active')) return;

  const tbody = document.getElementById('orders-tbody');
  const empty = document.getElementById('orders-empty');
  const table = document.getElementById('orders-table');
  if (!tbody) return;

  let filtered = orders;

  if (clientIdFilter) {
    const client = clients.find(c => c.id === clientIdFilter);
    filtered = filtered.filter(o => 
      o.clientId === clientIdFilter || 
      (client && o.clientEmail === client.email)
    );
  }

  if (filter !== 'Todas') {
    filtered = filtered.filter(o => o.status === filter);
  }

  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    filtered = filtered.filter(o =>
      o.id.toLowerCase().includes(q) ||
      (o.clientName && o.clientName.toLowerCase().includes(q)) ||
      (o.clientEmail && o.clientEmail.toLowerCase().includes(q))
    );
  }

  if (filtered.length === 0) {
    if (table) table.style.display = 'none';
    if (empty) empty.style.display = 'block';
  } else {
    if (table) table.style.display = '';
    if (empty) empty.style.display = 'none';
  }

  tbody.innerHTML = '';
  filtered.forEach(o => {
    const shortId = '#' + o.id.substring(0, 7).toUpperCase();
    const statusClass = o.status === 'Completado' ? 'completed' : o.status === 'Cancelado' ? 'cancelled' : 'pending';
    const statusLabel = o.status || 'Pendiente';
    const productCount = Array.isArray(o.items) ? o.items.length : 0;
    const total = typeof o.total === 'number' ? o.total : 0;
    const createdDate = o.createdAt ? formatDate(o.createdAt) : '—';

    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><span class="order-hash">${shortId}</span></td>
      <td>${escHtml(o.clientName || o.clientEmail || '—')}</td>
      <td>${productCount} producto${productCount !== 1 ? 's' : ''}</td>
      <td style="font-weight:800; color:#fff;">$${total.toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
      <td><span class="order-badge ${statusClass}">${statusLabel}</span></td>
      <td>${createdDate}</td>
      <td><button class="btn-table-action" data-order-id="${o.id}">Ver</button></td>
    `;

    tr.addEventListener('click', () => openOrderDrawer(o.id));

    const btn = tr.querySelector('.btn-table-action');
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openOrderDrawer(o.id);
    });

    tbody.appendChild(tr);
  });

  if (window.lucide) window.lucide.createIcons();
}

function openOrderDrawer(orderId) {
  const order = orders.find(o => o.id === orderId);
  if (!order) return;

  const drawer = document.getElementById('order-drawer');
  const body = document.getElementById('drawer-body');
  if (!drawer || !body) return;

  const shortId = '#' + order.id.substring(0, 7).toUpperCase();
  const statusClass = order.status === 'Completado' ? 'completed' : order.status === 'Cancelado' ? 'cancelled' : 'pending';
  const statusLabel = order.status || 'Pendiente';
  const total = typeof order.total === 'number' ? order.total : 0;

  let productsHtml = '';
  if (Array.isArray(order.items) && order.items.length > 0) {
    order.items.forEach(item => {
      productsHtml += `
        <div class="drawer-product-item">
          <div class="drawer-product-thumb">
            ${item.image ? `<img src="${item.image}" alt="">` : '📦'}
          </div>
          <div class="drawer-product-info">
            <div class="name">${escHtml(item.name || 'Producto')}</div>
            <div class="meta">Talla: ${escHtml(item.size || '—')} · Cant: ${item.qty || 1}</div>
            <div class="price">$${(item.price || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</div>
          </div>
        </div>
      `;
    });
  } else {
    productsHtml = '<p style="color:rgba(255,255,255,0.3); font-size:0.8rem;">Sin productos registrados en esta orden.</p>';
  }

  body.innerHTML = `
    <div class="drawer-section">
      <div class="drawer-section-title">Información de la Orden</div>
      <div class="drawer-info-row">
        <span class="label">ID</span>
        <span class="value order-hash">${shortId}</span>
      </div>
      <div class="drawer-info-row">
        <span class="label">Estado</span>
        <span class="value"><span class="order-badge ${statusClass}">${statusLabel}</span></span>
      </div>
      <div class="drawer-info-row">
        <span class="label">Total</span>
        <span class="value" style="color:var(--purple-light); font-size:1.1rem;">$${total.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
      </div>
      <div class="drawer-info-row">
        <span class="label">Fecha</span>
        <span class="value">${order.createdAt ? formatDate(order.createdAt) : '—'}</span>
      </div>
    </div>

    <div class="drawer-section">
      <div class="drawer-section-title">Cliente</div>
      <div class="drawer-info-row">
        <span class="label">Nombre</span>
        <span class="value">${escHtml(order.clientName || '—')}</span>
      </div>
      <div class="drawer-info-row">
        <span class="label">Email</span>
        <span class="value">${escHtml(order.clientEmail || '—')}</span>
      </div>
      <div class="drawer-info-row">
        <span class="label">Teléfono</span>
        <span class="value">${escHtml(order.clientPhone || '—')}</span>
      </div>
    </div>

    <div class="drawer-section">
      <div class="drawer-section-title">Productos (${Array.isArray(order.items) ? order.items.length : 0})</div>
      ${productsHtml}
    </div>
  `;

  drawer.classList.add('open');
}

window.closeOrderDrawer = () => {
  document.getElementById('order-drawer')?.classList.remove('open');
};

// Close drawer on overlay click
document.addEventListener('click', e => {
  const drawer = document.getElementById('order-drawer');
  if (e.target === drawer) window.closeOrderDrawer();
});

function initOrderSearch() {
  const input = document.getElementById('order-search');
  if (!input) return;
  input.addEventListener('input', () => {
    renderOrders(currentOrderFilter, input.value.trim());
  });
}

function initOrderFilters() {
  const buttons = document.querySelectorAll('[data-filter-group="orders"]');
  buttons.forEach(btn => {
    btn.addEventListener('click', () => {
      buttons.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentOrderFilter = btn.textContent.trim();
      renderOrders(currentOrderFilter, document.getElementById('order-search')?.value || '');
    });
  });
}

/* ═══ HELPERS ═══ */
function getInitials(name) {
  if (!name) return '?';
  return name.split(/[@\s]+/).filter(Boolean).map(w => w[0]).join('').toUpperCase().substring(0, 2);
}

function formatDate(dateVal) {
  try {
    let date;
    if (dateVal && dateVal.toDate) {
      date = dateVal.toDate();
    } else if (typeof dateVal === 'string') {
      date = new Date(dateVal);
    } else {
      return '—';
    }
    return date.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return '—';
  }
}

function escHtml(str) {
  if (typeof str !== 'string') return '';
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

/* ═══ LIGHTBOX ═══ */
window.openLightbox = (imgSrc) => {
  const overlay = document.getElementById('image-lightbox');
  const img = document.getElementById('lightbox-img');
  if (overlay && img) {
    img.src = imgSrc;
    overlay.classList.add('open');
  }
};

window.closeLightbox = () => {
  const overlay = document.getElementById('image-lightbox');
  if (overlay) {
    overlay.classList.remove('open');
  }
};

/* ═══ FAVORITES ═══ */
function initFavorites() {
  updateFavBadge();
}

function toggleFavorite(productId) {
  const idx = favorites.indexOf(productId);
  if (idx > -1) {
    favorites.splice(idx, 1);
  } else {
    favorites.push(productId);
  }
  localStorage.setItem('scp_favorites', JSON.stringify(favorites));
  updateFavBadge();
  renderProducts(currentFilter, document.getElementById('product-search')?.value || '');
}

function updateFavBadge() {
  const badge = document.getElementById('fav-badge');
  if (badge) {
    badge.textContent = favorites.length;
    badge.style.display = favorites.length > 0 ? 'flex' : 'none';
  }
}

function renderFavorites() {
  const grid = document.getElementById('favorites-grid');
  const empty = document.getElementById('favorites-empty');
  if (!grid) return;

  const favProducts = products.filter(p => favorites.includes(p.id));

  if (favProducts.length === 0) {
    grid.style.display = 'none';
    if (empty) empty.style.display = '';
    return;
  }

  grid.style.display = 'grid';
  if (empty) empty.style.display = 'none';
  grid.innerHTML = '';

  favProducts.forEach(p => {
    const card = document.createElement('div');
    card.className = 'product-card';
    card.innerHTML = `
      <div class="card-image-wrapper">
        <div class="card-badges">
          <span class="status-badge active">${escHtml(p.status || 'Activo')}</span>
        </div>
        ${p.image ? `<img src="${p.image}" alt="Product" style="object-fit:contain;">` : `<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:3rem;">📦</div>`}
        <button class="btn-fav active" title="Quitar de favoritos">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>
        </button>
      </div>
      <div class="card-body">
        <span class="card-category">${escHtml(p.category || 'Sin categoría')}</span>
        <h3 class="card-name">${escHtml(p.name)}</h3>
        <div class="card-price">${formatPrice(p.price)}</div>
      </div>
    `;
    card.querySelector('.btn-fav').onclick = (e) => {
      e.stopPropagation();
      toggleFavorite(p.id);
      renderFavorites();
    };
    card.onclick = () => viewProductDetail(p.id);
    grid.appendChild(card);
  });
}

/* ═══ CURRENCY SYSTEM ═══ */
function initCurrency() {
  // Restore saved currency
  document.querySelectorAll('.currency-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.currency === currentCurrency);
  });
  
  // Try to load rate from Firestore first (the most current one, whether auto or manual)
  getDoc(doc(db, 'config', 'exchange_rate')).then(snap => {
    if (snap.exists()) {
      bcvRate = snap.data().usd_to_bs;
      updateBcvUI();
    } else {
      // If no firestore record, try auto fetch
      fetchBcvRateAuto(true);
    }
  });
}

function updateBcvUI() {
  const rateDisplay = document.getElementById('bcv-rate-display');
  if (rateDisplay) rateDisplay.textContent = bcvRate.toLocaleString('es-VE', { minimumFractionDigits: 2 });
  const rateInput = document.getElementById('bcv-rate-input');
  if (rateInput) rateInput.value = bcvRate;
}

window.fetchBcvRateAuto = async (silent = false) => {
  const btn = document.getElementById('btn-sync-bcv');
  if (btn) btn.classList.add('loading');

  try {
    // Usamos una API alternativa más estable para web
    const response = await fetch('https://pydolarvenezuela-api.vercel.app/api/v1/dollar?page=bcv');
    const data = await response.json();
    
    // La estructura de esta API es data.monitors.bcv.price
    const rate = data?.monitors?.bcv?.price;
    
    if (rate) {
      bcvRate = parseFloat(rate);
      localStorage.setItem('scp_bcv_rate', bcvRate.toString());
      updateBcvUI();
      
      // Guardar en Firestore para todos los usuarios
      await setDoc(doc(db, 'config', 'exchange_rate'), { 
        usd_to_bs: bcvRate, 
        updatedAt: new Date().toISOString(),
        type: 'auto'
      }, { merge: true });

      if (!silent) alert('Tasa sincronizada con BCV: ' + bcvRate + ' Bs');
      
      if (currentCurrency === 'BS') {
        renderProducts(currentFilter, document.getElementById('product-search')?.value || '');
        renderCartItems();
      }
    } else {
      throw new Error('Formato de datos inválido');
    }
  } catch (err) {
    console.error('Error fetching BCV rate:', err);
    // Solo mostrar alerta si el usuario hizo clic manual y falló
    if (!silent) alert('No se pudo sincronizar automáticamente. Por favor, ingresa la tasa manual.');
  } finally {
    if (btn) btn.classList.remove('loading');
  }
};

function formatPrice(priceUSD) {
  const numPrice = Number(priceUSD) || 0;
  if (currentCurrency === 'BS') {
    const priceBs = numPrice * bcvRate;
    return `Bs ${priceBs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  return `$${numPrice.toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
}

window.setCurrency = (currency) => {
  currentCurrency = currency;
  localStorage.setItem('scp_currency', currency);
  document.querySelectorAll('.currency-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.currency === currency);
  });
  // Re-render everything with new currency
  renderProducts(currentFilter, document.getElementById('product-search')?.value || '');
  renderCartItems();
  const favSection = document.querySelector('[data-page="favorites"]');
  if (favSection && favSection.classList.contains('active')) renderFavorites();
};

window.updateBcvRate = () => {
  const input = document.getElementById('bcv-rate-input');
  if (!input) return;
  const newRate = parseFloat(input.value);
  if (isNaN(newRate) || newRate <= 0) {
    alert('Tasa inválida');
    return;
  }
  bcvRate = newRate;
  localStorage.setItem('scp_bcv_rate', bcvRate.toString());
  const rateDisplay = document.getElementById('bcv-rate-display');
  if (rateDisplay) rateDisplay.textContent = bcvRate.toLocaleString('es-VE', { minimumFractionDigits: 2 });
  // Also save to Firestore for persistence across devices
  setDoc(doc(db, 'config', 'exchange_rate'), { usd_to_bs: bcvRate, updatedAt: new Date().toISOString() }, { merge: true });
  alert('Tasa actualizada: 1 USD = ' + bcvRate + ' Bs');
  // Re-render if currently in BS
  if (currentCurrency === 'BS') {
    renderProducts(currentFilter, document.getElementById('product-search')?.value || '');
    renderCartItems();
  }
};

window.setLanguage = (lang) => {
  localStorage.setItem('scp_lang', lang);
  document.querySelectorAll('.lang-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.lang === lang);
  });
  // For now just visual toggle, full i18n would require translation keys
  alert(lang === 'en' ? 'Language set to English (coming soon)' : 'Idioma configurado a Español');
};

/* ═══ PROFILE ═══ */
function renderProfile() {
  const user = auth.currentUser;
  if (!user) return;

  const avatar = document.getElementById('profile-avatar');
  const name = document.getElementById('profile-name');
  const email = document.getElementById('profile-email');
  const role = document.getElementById('profile-role');
  const lastLogin = document.getElementById('profile-last-login');
  const uid = document.getElementById('profile-uid');

  if (avatar) {
    if (user.photoURL) {
      avatar.innerHTML = `<img src="${user.photoURL}" alt="Avatar" style="width:100%;height:100%;border-radius:50%;object-fit:cover;">`;
    } else {
      avatar.textContent = getInitials(user.displayName || user.email);
    }
  }
  if (name) name.textContent = user.displayName || user.email.split('@')[0];
  if (email) email.textContent = user.email;
  if (role) {
    role.textContent = userRole === 'admin' ? '🛡️ Administrador' : '👤 Cliente';
    role.className = 'profile-role ' + (userRole === 'admin' ? 'admin' : 'client');
  }
  if (lastLogin) lastLogin.textContent = new Date().toLocaleString('es-ES');
  if (uid) uid.textContent = user.uid;
}

/* ═══ SUPPORT ═══ */
window.submitSupport = async (e) => {
  e.preventDefault();
  const name = document.getElementById('support-name')?.value;
  const email = document.getElementById('support-email')?.value;
  const subject = document.getElementById('support-subject')?.value;
  const message = document.getElementById('support-message')?.value;

  try {
    // Save to Firestore
    await addDoc(collection(db, 'soporte'), {
      name, email, subject, message,
      createdAt: new Date().toISOString(),
      status: 'pending'
    });

    // Show success
    document.getElementById('support-form').style.display = 'none';
    document.getElementById('support-success').style.display = 'flex';

    // Also open mailto as backup
    const mailtoLink = `mailto:leomc0208@gmail.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`De: ${name} (${email})\n\n${message}`)}`;
    window.open(mailtoLink, '_blank');

    // Reset after 3s
    setTimeout(() => {
      document.getElementById('support-form').style.display = 'block';
      document.getElementById('support-success').style.display = 'none';
      document.getElementById('support-form').reset();
    }, 5000);
  } catch (err) {
    console.error('Error enviando soporte:', err);
    alert('Error al enviar. Intenta de nuevo.');
  }
};

/* ═══ PAGO MÓVIL (TRANSFERS) ═══ */
let pmList = [];

async function loadPagoMovilData() {
  try {
    const snap = await getDoc(doc(db, 'config', 'pagomovil'));
    if (snap.exists() && snap.data().cuentas) {
      pmList = snap.data().cuentas;
    } else {
      pmList = [ { banco: '', tipoCedula: 'V', cedula: '', telefono: '' } ];
    }
    renderPagoMovilList();
  } catch (err) {
    console.error("Error cargando pago movil:", err);
  }
}

function renderPagoMovilList() {
  const container = document.getElementById('pagomovil-list');
  const btnSaveAll = document.getElementById('btn-save-all-pm');
  if (!container) return;

  container.innerHTML = '';
  
  if (pmList.length > 0) {
    btnSaveAll.style.display = 'block';
  } else {
    btnSaveAll.style.display = 'none';
  }

  pmList.forEach((pm, index) => {
    const card = document.createElement('div');
    card.className = 'config-card';
    card.style.cssText = 'background:var(--glass); border:1px solid var(--glass-border); border-radius:16px; padding:20px; position:relative;';
    
    // Botón eliminar si hay más de 1
    const deleteBtnHtml = pmList.length > 1 
      ? `<button onclick="removePagoMovil(${index})" style="position:absolute; top:20px; right:20px; color:#ef4444; background:none; border:none; cursor:pointer;" title="Eliminar"><i data-lucide="trash-2" class="w-4 h-4"></i></button>`
      : '';

    card.innerHTML = `
      ${deleteBtnHtml}
      <div style="display:flex; align-items:center; gap:12px; margin-bottom:16px;">
        <div style="width:36px; height:36px; background:rgba(139, 92, 246, 0.15); border-radius:8px; display:flex; align-items:center; justify-content:center; color:var(--purple-light);">
          <i data-lucide="smartphone" class="w-5 h-5"></i>
        </div>
        <h2 style="color:#fff; font-size:1rem; font-weight:700;">Datos de Pago Móvil #${index + 1}</h2>
      </div>

      <div style="display:flex; flex-direction:column; gap:16px;">
        <div class="form-group" style="display:flex; flex-direction:column; gap:6px;">
          <label style="color:var(--text-secondary); font-size:0.7rem; font-weight:700; text-transform:uppercase;">Banco</label>
          <select class="pm-banco-input" required style="background:#fff; color:#000; border:1px solid var(--glass-border); border-radius:8px; padding:10px; font-size:0.85rem; outline:none;" onchange="updatePmData(${index}, 'banco', this.value)">
            <option value="" disabled ${!pm.banco ? 'selected' : ''}>Selecciona un banco</option>
            <option value="Banesco" ${pm.banco==='Banesco'?'selected':''}>Banesco</option>
            <option value="Banco de Venezuela" ${pm.banco==='Banco de Venezuela'?'selected':''}>Banco de Venezuela</option>
            <option value="Mercantil" ${pm.banco==='Mercantil'?'selected':''}>Mercantil</option>
            <option value="Provincial" ${pm.banco==='Provincial'?'selected':''}>Provincial</option>
            <option value="BNC" ${pm.banco==='BNC'?'selected':''}>BNC</option>
            <option value="Bancaribe" ${pm.banco==='Bancaribe'?'selected':''}>Bancaribe</option>
            <option value="Banco Exterior" ${pm.banco==='Banco Exterior'?'selected':''}>Banco Exterior</option>
            <option value="Banco Caroní" ${pm.banco==='Banco Caroní'?'selected':''}>Banco Caroní</option>
            <option value="BofA" ${pm.banco==='BofA'?'selected':''}>BofA (Zelle)</option>
          </select>
        </div>

        <div style="display:flex; gap:16px;">
          <div class="form-group" style="flex:1; display:flex; flex-direction:column; gap:6px;">
            <label style="color:var(--text-secondary); font-size:0.7rem; font-weight:700; text-transform:uppercase;">Cédula de Identidad</label>
            <div style="display:flex; gap:8px;">
              <select class="pm-tipo-cedula-input" style="width:60px; background:#fff; color:#000; border:1px solid var(--glass-border); border-radius:8px; padding:10px; font-size:0.85rem;" onchange="updatePmData(${index}, 'tipoCedula', this.value)">
                <option value="V" ${pm.tipoCedula==='V'?'selected':''}>V</option>
                <option value="E" ${pm.tipoCedula==='E'?'selected':''}>E</option>
                <option value="J" ${pm.tipoCedula==='J'?'selected':''}>J</option>
              </select>
              <input type="text" class="pm-cedula-input" placeholder="Ej: 12345678" value="${pm.cedula}" required style="flex:1; background:#fff; color:#000; border:1px solid var(--glass-border); border-radius:8px; padding:10px; font-size:0.85rem; outline:none;" oninput="updatePmData(${index}, 'cedula', this.value)">
            </div>
          </div>

          <div class="form-group" style="flex:1; display:flex; flex-direction:column; gap:6px;">
            <label style="color:var(--text-secondary); font-size:0.7rem; font-weight:700; text-transform:uppercase;">Teléfono</label>
            <input type="tel" class="pm-telefono-input" placeholder="Ej: 04121234567" value="${pm.telefono}" required style="background:#fff; color:#000; border:1px solid var(--glass-border); border-radius:8px; padding:10px; font-size:0.85rem; outline:none;" oninput="updatePmData(${index}, 'telefono', this.value)">
          </div>
        </div>
      </div>
    `;
    container.appendChild(card);
  });
  
  if (window.lucide) window.lucide.createIcons();
}

window.updatePmData = (index, field, value) => {
  if (pmList[index]) {
    pmList[index][field] = value;
  }
};

window.addNewPagoMovilForm = () => {
  pmList.push({ banco: '', tipoCedula: 'V', cedula: '', telefono: '' });
  renderPagoMovilList();
};

window.removePagoMovil = (index) => {
  pmList.splice(index, 1);
  renderPagoMovilList();
};

window.saveAllPagoMovil = async () => {
  // Simple validation
  const invalid = pmList.some(pm => !pm.banco || !pm.cedula || !pm.telefono);
  if (invalid) {
    alert("Por favor, completa todos los campos de los Pago Móviles agregados.");
    return;
  }

  const btn = document.getElementById('btn-save-all-pm');
  const originalText = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = 'Guardando...';

  try {
    await setDoc(doc(db, 'config', 'pagomovil'), {
      cuentas: pmList,
      updatedAt: new Date().toISOString()
    }, { merge: true });
    alert('¡Datos de Pago Móvil guardados con éxito!');
  } catch (err) {
    console.error("Error guardando pago movil:", err);
    alert('Error al guardar los datos.');
  } finally {
    btn.disabled = false;
    btn.innerHTML = originalText;
  }
};
