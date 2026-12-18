VIVIENNE ESSIEN — ACCOUNTING & FINANCE CONSULTANT
Website starter package

IMPORTANT: The files in this package have .txt extensions for easy copying.
Before running the project, rename each file as shown below and place it in this structure:

project-folder/
  server.js
  package.json
  .env
  .gitignore
  public/
    index.html
    styles.css
    script.js
    admin.html
    privacy.html
  data/                 (created automatically; keep private)

SETUP
1. Install Node.js 20 or newer.
2. Create the folders and rename the files as listed above.
3. Open a terminal in the project folder and run: npm install
4. Create a private .env file using .env.example as a guide.
5. Generate a bcrypt password hash:
   node -e "console.log(require('bcryptjs').hashSync('YOUR-STRONG-PASSWORD', 12))"
   Copy the output into ADMIN_PASSWORD_HASH in .env.
6. Set a long random SESSION_SECRET. Do not reuse a password.
7. Run: npm start
8. Open http://localhost:3000
9. Admin page: http://localhost:3000/admin.html

FOLDER NOTE
Create the data folder before starting. The database and session store are written there.
Do not publish the data folder or your .env file.

DEPLOYMENT
This is a Node.js application, not a static-only GitHub Pages site. Deploy it to a Node.js host with persistent disk/storage. Set the environment variables in the host dashboard, use HTTPS, and ensure ./data is on persistent storage. Confirm that the host supports SQLite persistence and backups before launch.

BEFORE GOING LIVE
- Replace/add your business email address and professional photograph.
- Review the biography and service descriptions for accuracy.
- Upload your current CV only after checking that it contains no private information.
- Have the privacy notice reviewed and add the correct business contact details, retention period and applicable privacy information for the UK and Nigeria.
- Configure persistent database storage, backups, strong admin credentials and HTTPS.
- Test booking submission, admin login, status updates and logout.
- Do not advertise statutory external audit or regulated assurance unless you hold the relevant authorisation/registration and meet applicable requirements.

BOOKING BEHAVIOUR
The form creates a request with Pending status. It does not check a live calendar, prevent two people requesting the same slot, send email notifications or automatically confirm appointments. You must review requests in the admin dashboard and contact the person to confirm.

This is a starter implementation, not a completed compliance or security review. Do not use it for live client data until deployment security, privacy wording, retention and backup arrangements have been checked.
