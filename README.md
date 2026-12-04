# ReceiptVault Pro
<img width="1472" height="829" alt="593534447-b76efbe3-9d20-4b33-b23e-6be2d8b551c0" src="https://github.com/user-attachments/assets/76cf1aa2-3690-4a42-8515-4d8d32ca7be5" />

ReceiptVault Pro is a modern, offline-capable Progressive Web App (PWA) that allows users to securely scan, organize, and store their receipts directly in their personal Google Drive. With zero database lock-in, users retain 100% ownership of their financial data.

## 🤳 Use Now

- Go to https://ReVault.free.nf/
- Log in using your Google account.
- (recommended) share to your home screen to use like an app (PWA)
- Enjoy!


## ✨ Features

- **Google Drive Integration**: All receipts and metadata are stored exclusively in a secure "ReceiptVault Pro" folder within the user's own Google Drive.
- **Smart Document Scanning**: Built-in camera support with document edge-detection and perspective correction.
- **Progressive Web App (PWA)**: Installable on iOS and Android home screens for a native app-like experience. Features auto-updating on new releases.
- **Expense Insights**: Visualize your spending habits with interactive charts (donut charts, bar charts) grouped by category or month.
- **Multi-Currency Support**: Track expenses in ILS, USD, EUR, GBP, AUD, CAD, CHF, JPY, CNY, and INR.
- **Bilingual Interface**: Full support for both English (LTR) and Hebrew (RTL) out of the box.
- **Admin Dashboard**: Manage user access, monitor active/banned users via a lightweight PHP backend.
- **Export Data**: Export all receipt data to a comprehensive CSV and download all receipt images in a single ZIP file.

## 🛠 Tech Stack

- **Frontend**: React (v18), Vite, React Router, Context API
- **Styling**: Vanilla CSS with comprehensive CSS variables and dark mode support
- **Backend/Storage**: Google Drive API (v3) for primary storage
- **Authentication**: Google Identity Services (OAuth 2.0)
- **User Management API**: Lightweight PHP backend (for managing allowed/banned users)

## 🚀 Getting Started

### Prerequisites

1. **Node.js** (v18 or higher)
2. **Google Cloud Console Project** with the Google Drive API enabled.
3. An **OAuth 2.0 Client ID** (Web application).
4. A **PHP Server** (for user management/admin features).

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/asafco83/ReceiptVault-Pro.git
   cd "ReceiptVault Pro"
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure Environment Variables**
   Create a `.env` file in the root directory:
   ```env
   VITE_GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
   VITE_ADMIN_EMAIL=your-admin-email@gmail.com
   VITE_API_BASE_URL=/api
   ```

4. **Run the Development Server**
   ```bash
   npm run dev
   ```

### 📦 Production Deployment

To build the app for production:

```bash
npm run build
```

This will generate a `dist/` folder. The Vite build process is configured to automatically copy the PHP backend (`api/`) and user data directories (`data/`) into `dist/`.

The build also writes `dist/api/config.local.php` from your `.env` (`VITE_GOOGLE_CLIENT_ID`, `VITE_ADMIN_EMAIL`). The PHP API uses these to verify each request's Google access token, so make sure both are set before building. This generated file is git-ignored and must not be committed.

Upload the contents of the `dist/` folder to your PHP-capable web host (e.g., InfinityFree, cPanel, Apache). 

**Important:** Ensure that the `data/` folder on your production server has write permissions (e.g., `chmod 755` or `777`) so the PHP scripts can update the `users.json` file.

## 🔐 Privacy & Security

ReceiptVault Pro is designed with privacy first. The application only requests the `drive.file` scope, meaning it can only access files and folders that the app itself has created. It cannot read, modify, or delete any other files in the user's Google Drive.

## 📄 License

&copy; 2026 ReceiptVault Pro. All rights reserved.
