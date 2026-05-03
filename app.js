/* SCP Store — Dashboard Controller v3 — Product CRUD with localStorage */

const STORAGE_KEY = 'scp_store_products';
let products = [];

document.addEventListener('DOMContentLoaded', () => {
  loadProducts();
  renderProducts();
  initNavigation();
  initSearch();
  initFilterButtons();
  initCheckAll();
  initProductSearch();

  // "Agregar producto" button in header
  document.getElementById('btn-add-product')?.addEventListener('click', openProductModal);
});

/* ═══ PRODUCT DATA ═══ */
function loadProducts() {
  try {
    const data = localStorage.getItem(STORAGE_KEY);
    products = data ? JSON.parse(data) : [];
  } catch { products = []; }
}

function saveProducts() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(products));
}

function generateId() {
  return 'p_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
}

const GRADIENTS = [
  'linear-gradient(135deg,#f0e6ff,#dcc8ff)',
  'linear-gradient(135deg,#e6f0ff,#c8d8ff)',
  'linear-gradient(135deg,#fff0e6,#ffe0c8)',
  'linear-gradient(135deg,#e6ffe6,#c8ffc8)',
  'linear-gradient(135deg,#ffe6e6,#ffc8c8)',
  'linear-gradient(135deg,#f5e6ff,#e0c8ff)',
  'linear-gradient(135deg,#e6ffff,#c8f0ff)',
  'linear-gradient(135deg,#fff9e6,#ffe8c8)',
];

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
          <button class="btn-delete" onclick="deleteProduct('${p.id}')" title="Eliminar">🗑</button>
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
           <button class="btn-outline" style="padding: 4px 8px; font-size: 0.7rem;" onclick="editProduct('${p.id}')">Editar</button>
        </div>
      </div>
    `;
    grid.appendChild(card);
  });

  tableInfo.textContent = `Mostrando ${filtered.length} de ${products.length} productos`;
}

/* ═══ IMAGE HANDLING ═══ */
let currentImageData = '';

function handleImageUpload(e) {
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
}

// Drag & Drop
document.addEventListener('DOMContentLoaded', () => {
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
        handleImageUpload({ target: input });
      }
    });
  }
});

/* ═══ MODAL & SAVE ═══ */
let editingProductId = null;

function openProductModal() {
  editingProductId = null;
  document.querySelector('.modal-title').textContent = 'Agregar Producto';
  document.getElementById('product-modal').classList.add('open');
  document.getElementById('product-form').reset();
  currentImageData = '';
  document.getElementById('image-preview').style.display = 'none';
  document.getElementById('upload-placeholder').style.display = 'block';
  setTimeout(() => document.getElementById('f-name').focus(), 200);
}

function editProduct(id) {
  const p = products.find(item => item.id === id);
  if (!p) return;

  editingProductId = id;
  document.querySelector('.modal-title').textContent = 'Editar Producto';
  document.getElementById('product-modal').classList.add('open');
  
  // Populate form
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

function saveProduct(e) {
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
  };

  if (editingProductId) {
    // Update existing
    const index = products.findIndex(p => p.id === editingProductId);
    if (index !== -1) {
      products[index] = { ...products[index], ...productData, updatedAt: new Date().toISOString() };
    }
  } else {
    // Create new
    const newProduct = {
      id: generateId(),
      ...productData,
      createdAt: new Date().toISOString(),
    };
    products.unshift(newProduct);
  }

  saveProducts();
  renderProducts();
  closeProductModal();
}

/* ═══ DELETE PRODUCT ═══ */
function deleteProduct(id) {
  const product = products.find(p => p.id === id);
  if (!product) return;
  
  // Custom confirmation for a more professional feel
  if (!confirm(`¿Estás seguro de eliminar "${product.name}"?\nEsta acción es irreversible.`)) return;
  
  products = products.filter(p => p.id !== id);
  saveProducts();
  renderProducts();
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

/* ═══ CHECK ALL ═══ */
function initCheckAll() {
  const checkAll = document.getElementById('check-all');
  if (!checkAll) return;
  checkAll.addEventListener('change', () => {
    document.querySelectorAll('.products-table tbody input[type="checkbox"]')
      .forEach(c => c.checked = checkAll.checked);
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

/* ═══ EXPLORE ACTION ═══ */
function exploreAction() {
  const btn = document.querySelector('.btn-explore');
  const orig = btn.textContent;
  btn.textContent = '✓ Containment Protocol Initiated';
  btn.style.background = '#22c55e';
  setTimeout(() => { btn.textContent = orig; btn.style.background = ''; }, 2500);
}

// Close modal on overlay click
document.addEventListener('click', e => {
  const modal = document.getElementById('product-modal');
  if (e.target === modal) closeProductModal();
});

// Close modal on Escape
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeProductModal();
});

function closeProductModal() {
  document.getElementById('product-modal').classList.remove('open');
}

function escHtml(str) {
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}
