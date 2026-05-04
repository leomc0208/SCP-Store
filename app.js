import { auth, db, storage } from './firebase-config.js';
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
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
  orderBy
} from "firebase/firestore";

let products = [];
let unsubscribeProducts = null;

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
        resolve(canvas.toDataURL('image/jpeg', 0.7)); // Comprimir a 70% calidad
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
        
        // Crear nueva diapositiva
        const slide = document.createElement('div');
        slide.className = 'carousel-slide';
        
        const img = document.createElement('img');
        img.src = data.url;
        img.alt = data.name || "SCP Gear";
        img.className = 'floating-product';
        
        slide.appendChild(img);
        carouselTrack.appendChild(slide);

        // Crear nuevo punto de paginación
        const dot = document.createElement('div');
        dot.className = 'dot';
        dot.addEventListener('click', () => {
          const allSlides = document.querySelectorAll('.carousel-slide');
          const idx = Array.from(allSlides).indexOf(slide);
          // La función showSlide se encarga de re-detectar todos los elementos
          window.dispatchEvent(new CustomEvent('heroNavigate', { detail: idx }));
        });
        pagination.appendChild(dot);
      }
    });
  });
}



/* ═══ AUTHENTICATION ═══ */
function initAuth() {
  onAuthStateChanged(auth, (user) => {
    if (user) {
      console.log("Agente autenticado:", user.email);
      document.body.classList.remove('auth-required');
      loginOverlay.classList.add('hidden');
      startRealtimeSync();
    } else {
      console.log("Protocolo de seguridad: Acceso denegado");
      document.body.classList.add('auth-required');
      loginOverlay.classList.remove('hidden');
      stopRealtimeSync();
    }
  });
}

async function handleLogin(e) {
  e.preventDefault();
  const email = document.getElementById('login-email').value;
  const pass = document.getElementById('login-password').value;
  authError.classList.remove('show');

  try {
    await signInWithEmailAndPassword(auth, email, pass);
  } catch (err) {
    showAuthError("Acceso denegado: Credenciales no válidas.");
  }
}

async function handleSignup(e) {
  e.preventDefault();
  const email = document.getElementById('signup-email').value;
  const pass = document.getElementById('signup-password').value;
  const confirmPass = document.getElementById('signup-confirm-password').value;
  authError.classList.add('hidden');

  if (pass !== confirmPass) {
    showAuthError("Los códigos de seguridad no coinciden.");
    return;
  }

  try {
    await createUserWithEmailAndPassword(auth, email, pass);
  } catch (err) {
    showAuthError("Error en el registro: " + err.message);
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
  const grid = document.getElementById('products-grid');
  const emptyState = document.getElementById('products-empty');
  const gridContainer = document.getElementById('grid-container');
  const subtitle = document.getElementById('products-subtitle');
  const tableInfo = document.getElementById('table-info');

  if (!grid) return;

  subtitle.textContent = `${products.length} objeto${products.length !== 1 ? 's' : ''} registrado${products.length !== 1 ? 's' : ''} en la base de datos de contención`;

  let filtered = products;
  if (filter !== 'Todos') {
    filtered = filtered.filter(p => p.status === filter);
  }
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    filtered = filtered.filter(p =>
      p.name.toLowerCase().includes(q) ||
      (p.sku && p.sku.toLowerCase().includes(q))
    );
  }

  if (products.length === 0) {
    emptyState.style.display = '';
    gridContainer.style.display = 'none';
  } else {
    emptyState.style.display = 'none';
    gridContainer.style.display = '';
  }

  grid.innerHTML = '';
  filtered.forEach(p => {
    const stockClass = p.stock === 0 ? 'out' : p.stock <= 5 ? 'low' : '';
    const statusClass = p.status === 'Activo' ? 'active' : p.status === 'Borrador' ? 'draft' : 'archived';

    const card = document.createElement('div');
    card.className = 'product-card';
    card.dataset.id = p.id;
    card.innerHTML = `
      <div class="card-image-wrapper">
        <div class="card-badges">
          <span class="status-badge ${statusClass}">${escHtml(p.status)}</span>
        </div>
        <div class="card-actions-overlay">
          <button class="btn-delete" data-id="${p.id}" title="Eliminar">🗑</button>
        </div>
        ${p.image ? `<img src="${p.image}" alt="Product">` : `<div style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; opacity:0.1; font-size:4rem;">📦</div>`}
      </div>
      <div class="card-body">
        <span class="card-category">${escHtml(p.category || 'Sin categoría')}</span>
        <h3 class="card-name">${escHtml(p.name)}</h3>
        <span class="card-price">$${Number(p.price).toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
      </div>
      <div class="card-footer">
        <div class="card-meta">
          <span class="card-stock ${stockClass}">${p.stock} en stock</span>
          <span class="card-vendor">${escHtml(p.vendor || 'Proveedor anónimo')}</span>
        </div>
        <div class="card-quick-actions">
           <button class="btn-outline edit-btn" style="padding: 4px 8px; font-size: 0.7rem;" data-id="${p.id}">Editar</button>
        </div>
      </div>
    `;
    
    // Attach event listeners manually for safety with modules
    card.querySelector('.btn-delete').onclick = () => deleteProduct(p.id);
    card.querySelector('.edit-btn').onclick = () => editProduct(p.id);
    
    grid.appendChild(card);
  });

  tableInfo.textContent = `Mostrando ${filtered.length} de ${products.length} productos`;
}

/* ═══ IMAGE HANDLING ═══ */
let currentImageData = '';

window.handleImageUpload = (e) => {
  const file = e.target.files[0];
  if (!file) return;

  if (file.size > 2 * 1024 * 1024) {
    alert('La imagen es demasiado grande (Máx. 2MB)');
    return;
  }

  const reader = new FileReader();
  reader.onload = (event) => {
    currentImageData = event.target.result;
    const preview = document.getElementById('image-preview');
    const placeholder = document.getElementById('upload-placeholder');
    preview.src = currentImageData;
    preview.style.display = 'block';
    placeholder.style.display = 'none';
  };
  reader.readAsDataURL(file);
};

// Drag & Drop
const zone = document.getElementById('image-upload-zone');
if (zone) {
  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('dragover'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('dragover'));
  zone.addEventListener('drop', e => {
    e.preventDefault();
    zone.classList.remove('dragover');
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) {
      const input = document.getElementById('f-image');
      const dt = new DataTransfer();
      dt.items.add(file);
      input.files = dt.files;
      window.handleImageUpload({ target: input });
    }
  });
}

/* ═══ MODAL & SAVE ═══ */
let editingProductId = null;

window.openProductModal = () => {
  editingProductId = null;
  document.querySelector('.modal-title').textContent = 'Agregar Producto';
  document.getElementById('product-modal').classList.add('open');
  document.getElementById('product-form').reset();
  currentImageData = '';
  document.getElementById('image-preview').style.display = 'none';
  document.getElementById('upload-placeholder').style.display = 'block';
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
  document.getElementById('f-sku').value = p.sku || '';
  document.getElementById('f-price').value = p.price;
  document.getElementById('f-stock').value = p.stock;
  document.getElementById('f-status').value = p.status;
  document.getElementById('f-category').value = p.category || '';
  document.getElementById('f-vendor').value = p.vendor || '';
  
  currentImageData = p.image || '';
  const preview = document.getElementById('image-preview');
  const placeholder = document.getElementById('upload-placeholder');
  
  if (currentImageData) {
    preview.src = currentImageData;
    preview.style.display = 'block';
    placeholder.style.display = 'none';
  } else {
    preview.style.display = 'none';
    placeholder.style.display = 'block';
  }

  setTimeout(() => document.getElementById('f-name').focus(), 200);
}

window.saveProduct = async (e) => {
  e.preventDefault();
  
  const productData = {
    name: document.getElementById('f-name').value.trim(),
    sku: document.getElementById('f-sku').value.trim(),
    price: parseFloat(document.getElementById('f-price').value) || 0,
    stock: parseInt(document.getElementById('f-stock').value) || 0,
    status: document.getElementById('f-status').value,
    category: document.getElementById('f-category').value.trim(),
    vendor: document.getElementById('f-vendor').value.trim(),
    image: currentImageData,
    updatedAt: new Date().toISOString()
  };

  try {
    if (editingProductId) {
      await updateDoc(doc(db, "products", editingProductId), productData);
    } else {
      productData.createdAt = new Date().toISOString();
      await addDoc(collection(db, "products"), productData);
    }
    window.closeProductModal();
  } catch (err) {
    console.error("Error guardando producto:", err);
    alert("Error al guardar en la base de datos de la Fundación.");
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
const PAGE_MAP = { 'nav-home': 'home', 'nav-products': 'products' };

function initNavigation() {
  document.querySelectorAll('.nav-item').forEach(item => {
    item.addEventListener('click', e => {
      e.preventDefault();
      document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
      item.classList.add('active');
      const pageId = PAGE_MAP[item.id];
      if (pageId) {
        document.querySelectorAll('.page-section').forEach(p => p.classList.remove('active'));
        const target = document.querySelector(`[data-page="${pageId}"]`);
        if (target) {
          target.classList.add('active');
          target.style.animation = 'none';
          target.offsetHeight;
          target.style.animation = '';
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
  if (e.key === 'Escape') window.closeProductModal();
});

function escHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}
