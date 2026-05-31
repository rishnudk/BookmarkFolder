// ---------------------------------------------------------
// GLOBAL STATE
// ---------------------------------------------------------
let bookmarks = [];
let folders = []; // { id, title }
let editingId = null;
let openFolders = {};
let dragSourceTile = null;
let dragPlaceholder = null;

const ROOT_FOLDER_TITLE = "DK Custom Tab";
let rootFolderId = null;

// ---------------------------------------------------------
// LOAD EVERYTHING
// ---------------------------------------------------------
async function loadAll() {
  try {
    const res = await chrome.storage.sync.get(["openFolders"]);
    openFolders = res.openFolders || {};

    const searchRes = await chrome.bookmarks.search({ title: ROOT_FOLDER_TITLE });
    
    let root = searchRes.find(b => b.url === undefined && b.title === ROOT_FOLDER_TITLE);
    if (!root) {
      root = await chrome.bookmarks.create({ title: ROOT_FOLDER_TITLE });
    }
    rootFolderId = root.id;

    const tree = await chrome.bookmarks.getSubTree(rootFolderId);
    
    folders = [];
    bookmarks = [];

    const rootChildren = tree[0].children || [];
    
    let defaultFolder = rootChildren.find(c => c.url === undefined && c.title === "Default");
    if (!defaultFolder) {
      defaultFolder = await chrome.bookmarks.create({ parentId: rootFolderId, title: "Default" });
      rootChildren.push({ ...defaultFolder, children: [] });
    }

    // --- MIGRATION BLOCK: Import old bookmarks from sync storage ---
    const oldStorage = await chrome.storage.sync.get(["bookmarks", "folders", "migratedToBookmarks"]);
    if (!oldStorage.migratedToBookmarks && oldStorage.bookmarks && oldStorage.bookmarks.length > 0) {
      console.log("Migrating old bookmarks to native Chrome bookmarks...");
      
      const oldFolders = oldStorage.folders || ["Default"];
      const folderIdMap = {};
      
      for (const fName of oldFolders) {
        let existing = rootChildren.find(c => c.url === undefined && c.title === fName);
        if (!existing) {
          existing = await chrome.bookmarks.create({ parentId: rootFolderId, title: fName });
          rootChildren.push({ ...existing, children: [] });
        }
        folderIdMap[fName] = existing.id;
      }
      
      for (const bm of oldStorage.bookmarks) {
        if (!bm.name || !bm.url) continue;
        const fName = bm.folder || "Default";
        const pId = folderIdMap[fName] || defaultFolder.id;
        
        await chrome.bookmarks.create({
          parentId: pId,
          title: bm.name,
          url: bm.url
        });
      }
      
      await chrome.storage.sync.set({ migratedToBookmarks: true });
      
      // Refresh the tree after migration
      const freshTree = await chrome.bookmarks.getSubTree(rootFolderId);
      rootChildren.length = 0;
      rootChildren.push(...(freshTree[0].children || []));
    }
    // --- END MIGRATION BLOCK ---

    // Move any bookmarks mistakenly placed in the root directly to 'Default' folder
    for (const child of rootChildren) {
      if (child.url !== undefined) {
        await chrome.bookmarks.move(child.id, { parentId: defaultFolder.id });
      }
    }

    // Refresh tree if we moved things
    const freshTree = await chrome.bookmarks.getSubTree(rootFolderId);
    const freshChildren = freshTree[0].children || [];

    freshChildren.forEach(child => {
      if (child.url === undefined) {
        folders.push({ id: child.id, title: child.title });
        if (openFolders[child.id] === undefined) {
          openFolders[child.id] = child.title === "Default";
        }
        
        if (child.children) {
          child.children.forEach(bm => {
            if (bm.url) {
              bookmarks.push({
                id: bm.id,
                name: bm.title,
                url: bm.url,
                folderId: child.id,
                icon: favicon(bm.url),
                index: bm.index
              });
            }
          });
        }
      }
    });

    await chrome.storage.sync.set({ openFolders });

    folders.sort((a, b) => {
      if (a.title === "Default") return -1;
      if (b.title === "Default") return 1;
      return a.title.localeCompare(b.title);
    });

    renderFolders();
    populateFolderSelect();
    renderGoogleApps();
  } catch (error) {
    console.error("Error loading bookmarks:", error);
  }
}

loadAll();

// ---------------------------------------------------------
// UTILS
// ---------------------------------------------------------
function favicon(url) {
  try {
    return `https://www.google.com/s2/favicons?sz=64&domain=${new URL(url).hostname}`;
  } catch {
    return "default.png";
  }
}

function groupBookmarks() {
  const map = {};
  folders.forEach(f => (map[f.id] = []));

  bookmarks.forEach(b => {
    if (!map[b.folderId]) map[b.folderId] = [];
    map[b.folderId].push(b);
  });
  
  Object.keys(map).forEach(folderId => {
    map[folderId].sort((a, b) => (a.index || 0) - (b.index || 0));
  });
  
  return map;
}

function closeAllMenus() {
  document.querySelectorAll(".menu").forEach(m => (m.style.display = "none"));
}

document.addEventListener("click", e => {
  if (!e.target.closest(".menu") && !e.target.closest(".dots")) {
    closeAllMenus();
  }
});

// ---------------------------------------------------------
// RENDER UI
// ---------------------------------------------------------
function renderFolders() {
  const container = document.getElementById("bookmarkGrid");
  container.innerHTML = "";

  const grouped = groupBookmarks();

  folders.forEach(folderObj => {
    const folderId = folderObj.id;
    const folderTitle = folderObj.title;
    const items = grouped[folderId] || [];

    const header = document.createElement("div");
    header.className = "folder-header";
    header.innerHTML = `
      <svg class="folder-arrow" viewBox="0 0 24 24">
        <path fill="white" d="M8 5l8 7-8 7z"></path>
      </svg>
      <span class="folder-name">${folderTitle}</span>
      <button class="delete-folder-btn" data-folder="${folderId}">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
          <path d="M3 6h18" stroke="#ff6b6b" stroke-width="2" stroke-linecap="round"/>
          <path d="M8 6V4h8v2" stroke="#ff6b6b" stroke-width="2" stroke-linecap="round"/>
          <path d="M10 11v6" stroke="#ff6b6b" stroke-width="2" stroke-linecap="round"/>
          <path d="M14 11v6" stroke="#ff6b6b" stroke-width="2" stroke-linecap="round"/>
          <path d="M5 6l1 14h12l1-14" stroke="#ff6b6b" stroke-width="2" stroke-linecap="round"/>
        </svg>
      </button>
    `;
    container.appendChild(header);

    header.querySelector(".delete-folder-btn").addEventListener("click", async e => {
      e.stopPropagation();
      if (folderTitle === "Default") return alert("Cannot delete Default folder.");

      const ok = confirm(`Delete folder "${folderTitle}" and its bookmarks?`);
      if (!ok) return;

      await deleteFolder(folderId);
    });

    header.querySelector(".folder-name").addEventListener("click", e => {
      e.stopPropagation();
      renameFolder(folderId, folderTitle);
    });

    const grid = document.createElement("div");
    grid.className = "folder-grid";
    grid.dataset.folder = folderId;

    if (!openFolders[folderId]) {
      grid.classList.add("collapsed");
      header.querySelector(".folder-arrow").style.transform = "rotate(-90deg)";
    }

    header.addEventListener("click", e => {
      if (e.target.closest(".folder-name") || e.target.closest(".delete-folder-btn")) return;

      const isCollapsed = grid.classList.toggle("collapsed");
      header.querySelector(".folder-arrow").style.transform = isCollapsed
        ? "rotate(-90deg)"
        : "rotate(0deg)";

      openFolders[folderId] = !isCollapsed;
      chrome.storage.sync.set({ openFolders });
    });

    grid.addEventListener("dragover", handleGridDragOver);
    grid.addEventListener("drop", handleGridDrop);

    header.addEventListener("dragover", e => {
      e.preventDefault();
      header.classList.add("folder-drop-target");
    });
    header.addEventListener("dragleave", () => {
      header.classList.remove("folder-drop-target");
    });
    header.addEventListener("drop", async e => {
      e.preventDefault();
      header.classList.remove("folder-drop-target");
      if (!dragSourceTile) return;

      const draggedId = dragSourceTile.dataset.id;
      await chrome.bookmarks.move(draggedId, { parentId: folderId });
      await loadAll();
    });

    items.forEach(b => {
      const tile = document.createElement("div");
      tile.className = "tile";
      tile.draggable = true;
      tile.dataset.id = b.id;

      tile.innerHTML = `
        <div class="icon-wrap">
          <img src="${b.icon}" width="32" onerror="this.onerror=null; this.src='default.png';">
        </div>
        <div class="tile-name">${b.name}</div>
        <svg class="dots" width="20" height="20" viewBox="0 0 24 24">
          <circle cx="12" cy="5" r="2"></circle>
          <circle cx="12" cy="12" r="2"></circle>
          <circle cx="12" cy="19" r="2"></circle>
        </svg>
        <div class="menu">
          <button class="menu-btn edit-btn">Edit</button>
          <button class="menu-btn delete-btn">Delete</button>
        </div>
      `;

      tile.querySelector(".icon-wrap").addEventListener("click", () => {
        window.location.href = b.url;
      });

      tile.querySelector(".dots").addEventListener("click", e => {
        e.stopPropagation();
        closeAllMenus();
        tile.querySelector(".menu").style.display = "flex";
      });

      tile.querySelector(".edit-btn").addEventListener("click", () => {
        editingId = b.id;
        openModal(b.name, b.url, b.folderId);
      });

      tile.querySelector(".delete-btn").addEventListener("click", async () => {
        await chrome.bookmarks.remove(b.id);
        await loadAll();
      });

      tile.addEventListener("dragstart", handleDragStart);
      tile.addEventListener("dragover", handleDragOver);
      tile.addEventListener("drop", handleDrop);
      tile.addEventListener("dragend", handleDragEnd);

      grid.appendChild(tile);
    });

    container.appendChild(grid);
  });
}

// ---------------------------------------------------------
// DRAG + DROP
// ---------------------------------------------------------
function handleDragStart(e) {
  dragSourceTile = this;
  dragPlaceholder = document.createElement("div");
  dragPlaceholder.className = "tile-placeholder";
  dragPlaceholder.style.height = `${this.offsetHeight}px`;
  this.classList.add("dragging");
}

function handleDragOver(e) {
  e.preventDefault();
  const grid = this.parentElement;
  if (!dragPlaceholder) return;
  const rect = this.getBoundingClientRect();
  const isAfter = e.clientY > rect.top + rect.height / 2;
  if (isAfter) {
    grid.insertBefore(dragPlaceholder, this.nextSibling);
  } else {
    grid.insertBefore(dragPlaceholder, this);
  }
}

async function handleDrop(e) {
  e.preventDefault();
  if (!dragSourceTile) return;

  const grid = this.parentElement;
  const newFolderId = grid.dataset.folder;

  if (dragPlaceholder && dragPlaceholder.parentElement) {
    grid.insertBefore(dragSourceTile, dragPlaceholder);
  }

  dragPlaceholder?.remove();
  dragPlaceholder = null;

  const draggedId = dragSourceTile.dataset.id;
  const tiles = [...grid.querySelectorAll(".tile")];
  const newIndex = tiles.indexOf(dragSourceTile);

  await chrome.bookmarks.move(draggedId, { parentId: newFolderId, index: newIndex });
  await loadAll();
}

function handleGridDragOver(e) {
  e.preventDefault();
  if (!dragPlaceholder || !dragSourceTile) return;
  const tiles = [...this.querySelectorAll(".tile:not(.dragging)")];
  if (tiles.length === 0) {
    this.appendChild(dragPlaceholder);
  }
}

async function handleGridDrop(e) {
  e.preventDefault();
  if (!dragSourceTile) return;

  const grid = this;
  const newFolderId = grid.dataset.folder;

  if (dragPlaceholder && dragPlaceholder.parentElement === grid) {
    grid.insertBefore(dragSourceTile, dragPlaceholder);
  } else {
    grid.appendChild(dragSourceTile);
  }

  dragPlaceholder?.remove();
  dragPlaceholder = null;

  const draggedId = dragSourceTile.dataset.id;
  const tiles = [...grid.querySelectorAll(".tile")];
  const newIndex = tiles.indexOf(dragSourceTile);

  await chrome.bookmarks.move(draggedId, { parentId: newFolderId, index: newIndex });
  await loadAll();
}

function handleDragEnd(e) {
  this.classList.remove("dragging");
  if (dragPlaceholder) {
    dragPlaceholder.remove();
    dragPlaceholder = null;
  }
  dragSourceTile = null;
}

// ---------------------------------------------------------
// POPULATE FOLDER SELECT
// ---------------------------------------------------------
function populateFolderSelect(selectedId = null) {
  const select = document.getElementById("folderSelect");
  if (!select) return;
  
  select.innerHTML = "";
  
  folders.forEach(folderObj => {
    const option = document.createElement("option");
    option.value = folderObj.id;
    option.textContent = folderObj.title;
    select.appendChild(option);
  });
  
  if (selectedId) {
    select.value = selectedId;
  } else if (folders.length > 0) {
    const def = folders.find(f => f.title === "Default");
    select.value = def ? def.id : folders[0].id;
  }
}

// ---------------------------------------------------------
// MODAL + ADD / EDIT BOOKMARK
// ---------------------------------------------------------
const modal = document.getElementById("modal");
const nameInput = document.getElementById("inputName");
const urlInput = document.getElementById("inputURL");
const folderSelect = document.getElementById("folderSelect");
const newFolderInput = document.getElementById("newFolderInput");
const addFolderBtn = document.getElementById("addFolderBtn");

document.getElementById("openModalBtn").addEventListener("click", () => {
  editingId = null;
  const def = folders.find(f => f.title === "Default");
  openModal("", "", def ? def.id : null);
});

document.getElementById("cancelBtn").addEventListener("click", () => {
  modal.classList.add("hidden");
});

function openModal(name, url, folderId) {
  nameInput.value = name;
  urlInput.value = url;
  newFolderInput.classList.add("hidden");
  newFolderInput.value = "";
  populateFolderSelect(folderId);
  modal.classList.remove("hidden");
}

addFolderBtn.addEventListener("click", () => {
  newFolderInput.classList.remove("hidden");
  newFolderInput.focus();
});

newFolderInput.addEventListener("keydown", async e => {
  if (e.key !== "Enter") return;

  const title = newFolderInput.value.trim();
  if (!title) return;

  let existing = folders.find(f => f.title === title);
  let newFolderId;
  if (!existing) {
    const newFolder = await chrome.bookmarks.create({ parentId: rootFolderId, title });
    openFolders[newFolder.id] = true;
    await chrome.storage.sync.set({ openFolders });
    folders.push({ id: newFolder.id, title: newFolder.title });
    newFolderId = newFolder.id;
  } else {
    newFolderId = existing.id;
  }

  populateFolderSelect(newFolderId);
  renderFolders();

  newFolderInput.value = "";
  newFolderInput.classList.add("hidden");
});

modal.addEventListener("keydown", e => {
  if (e.key === "Enter" && newFolderInput.classList.contains("hidden")) {
    e.preventDefault();
    saveBookmark();
  }
});

document.getElementById("saveBtn").addEventListener("click", saveBookmark);

async function saveBookmark() {
  const name = nameInput.value.trim();
  const url = urlInput.value.trim();
  const newFolderName = newFolderInput.value.trim();
  let folderId = folderSelect.value;

  if (!name || !url) return;

  if (newFolderName && !newFolderInput.classList.contains("hidden")) {
    let existing = folders.find(f => f.title === newFolderName);
    if (!existing) {
      const newFolder = await chrome.bookmarks.create({ parentId: rootFolderId, title: newFolderName });
      openFolders[newFolder.id] = true;
      await chrome.storage.sync.set({ openFolders });
      folderId = newFolder.id;
    } else {
      folderId = existing.id;
    }
  }

  if (editingId) {
    await chrome.bookmarks.update(editingId, { title: name, url });
    const b = bookmarks.find(bm => bm.id === editingId);
    if (b && b.folderId !== folderId) {
      await chrome.bookmarks.move(editingId, { parentId: folderId });
    }
  } else {
    await chrome.bookmarks.create({ parentId: folderId, title: name, url });
  }

  modal.classList.add("hidden");
  newFolderInput.value = "";
  newFolderInput.classList.add("hidden");
  
  await loadAll();
}

// ---------------------------------------------------------
// DELETE + RENAME FOLDER
// ---------------------------------------------------------
async function deleteFolder(id) {
  await chrome.bookmarks.removeTree(id);
  delete openFolders[id];
  await chrome.storage.sync.set({ openFolders });
  await loadAll();
}

async function renameFolder(id, oldTitle) {
  const newTitle = prompt("Rename folder:", oldTitle);
  if (!newTitle || newTitle.trim() === oldTitle) return;

  const trimmed = newTitle.trim();
  if (folders.find(f => f.title === trimmed)) {
    alert("Already exists.");
    return;
  }

  await chrome.bookmarks.update(id, { title: trimmed });
  await loadAll();
}

// ---------------------------------------------------------
// GOOGLE APPS
// ---------------------------------------------------------
function renderGoogleApps() {
  const div = document.getElementById("googleApps");
  if (!div) return;
  div.innerHTML = "";

  const apps = [
    { name: "Gmail", url: "https://mail.google.com", icon: "https://www.google.com/s2/favicons?sz=64&domain=gmail.com" },
    { name: "Drive", url: "https://drive.google.com" },
    { name: "YouTube", url: "https://youtube.com" },
    { name: "Meet", url: "https://meet.google.com" },
    { name: "Calendar", url: "https://calendar.google.com" },
    { name: "Sheets", url: "https://sheets.google.com" },
    { name: "Gemini", url: "https://gemini.google.com" }
  ];

  apps.forEach(app => {
    const item = document.createElement("div");
    item.className = "app-item";
    const iconUrl = app.icon || favicon(app.url);
    item.innerHTML = `<img src="${iconUrl}" width="20"><span>${app.name}</span>`;
    item.addEventListener("click", () => window.location.href = app.url);
    div.appendChild(item);
  });
}

// ---------------------------------------------------------
// IMPORT / EXPORT (MANUAL BACKUP)
// ---------------------------------------------------------
const exportBtn = document.getElementById("exportBtn");
const importBtn = document.getElementById("importBtn");
const importFile = document.getElementById("importFile");

if (exportBtn) {
  exportBtn.addEventListener("click", async () => {
    // Generate a backup of the current tree
    const tree = await chrome.bookmarks.getSubTree(rootFolderId);
    const dataStr = JSON.stringify(tree[0], null, 2);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    
    const a = document.createElement("a");
    a.href = url;
    a.download = `bookmark_backup_${new Date().toISOString().slice(0,10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });
}

if (importBtn) {
  importBtn.addEventListener("click", () => importFile.click());
}

if (importFile) {
  importFile.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const backupData = JSON.parse(event.target.result);
        
        if (!backupData.children) {
          throw new Error("Invalid backup format");
        }

        // Warning to user
        const ok = confirm("This will import folders/bookmarks from the backup into your current setup. Proceed?");
        if (!ok) return;

        console.log("Importing...");
        for (const child of backupData.children) {
          if (child.url === undefined) {
            // It's a folder, create it or find it
            let existingFolder = folders.find(f => f.title === child.title);
            let targetFolderId;
            
            if (!existingFolder) {
              const newF = await chrome.bookmarks.create({ parentId: rootFolderId, title: child.title });
              targetFolderId = newF.id;
            } else {
              targetFolderId = existingFolder.id;
            }

            // Create bookmarks inside
            if (child.children) {
              for (const bm of child.children) {
                if (bm.url) {
                  await chrome.bookmarks.create({
                    parentId: targetFolderId,
                    title: bm.title,
                    url: bm.url
                  });
                }
              }
            }
          }
        }
        
        alert("Import successful!");
        await loadAll();
        
      } catch (err) {
        alert("Failed to parse backup file: " + err.message);
      }
      importFile.value = ""; // Reset file input
    };
    reader.readAsText(file);
  });
}
