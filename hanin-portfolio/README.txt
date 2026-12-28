Dr. Hanin Elmligy - landing page
================================

How to open it
--------------
Unzip the folder, then double-click index.html. That is all - it works offline,
fonts included. No installation, no build step.

Files
-----
index.html        the page content (text lives here)
css/style.css     colours, spacing, layout
css/fonts.css     the embedded fonts (do not edit)
js/script.js      the scroll animation and the clinical cases viewer
images/           every photo goes here


Which picture to replace
------------------------
All photos are plain JPG files. Replace a file with your own, keeping the same
file name, and the page updates. Nothing else to change.

The portrait is a stock photo; swap it for her own when you have it.

1. The clinic photo behind her name, at the top of the page
     images/clinic.jpg
   Any size; it is cropped to a wide band across the top of the page. Keep the
   chair and the room in the upper half of the picture, because that is the part
   that shows. A tall (portrait) photo works fine.

2. Her portrait, in the About Me section
     images/portrait.jpg
   Best size: portrait shape, about 900 x 1125 px (4:5). It is cropped to fill
   the frame, so keep her face in the middle.

3. The six clinical cases (section "Clinical Cases")
   Photos only - no text above or below them.
     images/case-01.jpg  ...  images/case-06.jpg
   Each photo is shown whole (never cropped), in a 3-column layout (2 on
   phones), at its own shape. Replace a file keeping the same name. Tapping a
   photo opens it larger; arrows / swipe move between cases.

   Cases 07-10 (images/case-07.jpg ... case-10.jpg) are the four smaller photos
   in the row under the six main ones. To add more, copy one
   <button class="case"> ... </button> line inside <div class="grid-more">.


Text you will want to change
----------------------------
Open index.html in any text editor.

- Her name: search for  Dr. Hanin Elmligy  (it is in the header and in the
  browser tab title). Keep the spelling as it is in both places.
- The Arabic line under the tagline: search for  حنين محمد
- The About Me paragraph: search for  I'm a general dentist
- Education: search for  Faculty of Dentistry  and  University &amp; graduation
  year  and type her real faculty and university.
- Experience: search for  Clinical experience in general dentistry  - the three
  bullets under Experience &amp; Training are placeholders, edit or delete them.
- Phone, email, address: search for  +20 10 20052307 ,  haneenelmligy@gmail.com
  and  Mansoura, Bani Ebaid . The phone and email are also links (href="tel:..."
  and href="mailto:...") - update both places if they change.
- WhatsApp and Facebook icons (footer): search for  wa.me/201020052307  and
  facebook.com/share  to change the links.
- The CV button in the top section: put her CV file in this folder (for example
  cv.pdf) and search for  <a class="hbtn" href="#" download>  - change the href
  to  href="cv.pdf" .

Colours
-------
Open css/style.css and edit the values at the top under :root.
  --navy      the dark blue
  --blue      the lighter blue
  --ink       the body text colour


Editing the site without code (dashboard)
-----------------------------------------
Open   https://hanin-portfolio-six.vercel.app/admin.html
and sign in with the GitHub account that owns this repo (ahmedelmeligy1).

From there you can:
  - upload new clinical case photos - they are resized to at most 1000x1400,
    turned into JPEG and added to the end of the gallery
  - remove a photo
  - edit the About Me paragraphs, the Education block and the Experience block

Press Publish when you are done. The dashboard writes the changes into
index.html and images/ in the repo and Vercel rebuilds the site by itself,
usually in under a minute.

The first sign-in shows a short code: type it at github.com/login/device while
signed in to GitHub. After that the browser remembers the sign-in.
To sign out: press "Sign out" in the dashboard, or remove the app at
https://github.com/settings/applications

Files the dashboard uses: admin.html, css/admin.css, js/admin.js and
api/gh.js (a small relay for GitHub's device login). The public page does not
load any of them, so the site itself is exactly the same as before.


Backup of the site before the dashboard
---------------------------------------
Kept in the repo:
  branch  backup/pre-admin
  tag     backup-pre-admin-2026-12-28
and as a zip outside GitHub: hanin-site-backup-2026-12-28.zip in Google Drive.

To put that version back on the live site:
  git checkout main
  git reset --hard backup/pre-admin
  git push --force origin main
Vercel then rebuilds the old version.
