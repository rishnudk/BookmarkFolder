#  BookmarkFolder — A Customizable New Tab Bookmark Dashboard (Chrome Extension)

BookmarkFolder is a fully customizable **New Tab replacement** for Chrome.  
It lets you organize bookmarks into folders, drag & drop, rename, reorder, and manage them visually — all stored using Chrome Sync.

This project was built to replace cluttered bookmark bars with a clean and fast dashboard.

---

## 📸 Screenshot / Video

![Screenshot](assets/Screenshot.png)
![Video](assets/Video.gif)


## ✨ Features

### 📁 Folder System  
- Create unlimited folders  
- Rename folders  
- Delete folders (with confirmation)  
- Bookmarks automatically move with folders  
- Drag a bookmark into another folder by dragging onto the folder header  

### 🔖 Bookmark Management  
- Add bookmark (Name + URL + optional folder)  
- Edit bookmark  
- Delete bookmark  
- Drag & drop reordering within a folder  
- Drag into another folder  
- Auto-fetch favicon  
- Default icon fallback if favicon fails  

### 🔽 Smart Folder Behavior  
- BookmarkFolder remembers which folders are open/collapsed  
- Only “Default” folder is expanded when extension is used for the first time  
- Refreshing the tab does **not** reset the open state  

### 🖼 Clean UI  
- Hover effects  
- Smooth collapse/expand animations  
- Right-side Google Apps quick launcher  

### 🌐 Google Apps Sidebar  
Quick shortcuts to:  
Gmail, Drive, YouTube, Meet, Calendar, Sheets, Gemini  
(each with auto-loaded favicons)

---

## 🏗 Tech Stack

- **Vanilla JavaScript (no frameworks)**  
- **Chrome Extensions API (Manifest V3)**  
- **Chrome Storage Sync**  
- **HTML + CSS**  

---


## 🛠 Installation (Developer Mode)

1. Open **chrome://extensions**
2. Enable **Developer mode** (top right)
3. Click **Load Unpacked**
4. Select your project folder
5. Open a new tab → BookmarkFolder loads instantly

---
## ⭐ If you like BookmarkFolder

Give the repo a **star** 🌟 on GitHub — it helps a lot!


## ☁️ Firebase Cloud Backup (optional)

You can now back up and restore your bookmarks using Firebase so reinstalling the extension won’t lose your data.

1. Create a Firebase project
2. Enable **Authentication → Email/Password**
3. Enable **Firestore Database** (start in test mode while developing)
4. Open the new tab page and enter:
   - Firebase Web API Key
   - Firebase Project ID
5. Sign up / sign in from the sidebar panel
6. Use **Backup to Cloud** and **Restore from Cloud**

### Firestore document path used
`bookmarkfolderUsers/{firebaseLocalUserId}`

Each document stores:
- `data` (stringified JSON payload)
- `updatedAt` (unix timestamp in ms)

> Security note: set Firestore security rules so users can only read/write their own doc.
