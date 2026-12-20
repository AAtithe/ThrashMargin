// The Race of Scorpions page's one script. External because the Content-Security-Policy forbids
// inline scripts (vercel.json).
//
// Two jobs, both presentational:
//   1. The light/dark toggle, on the same tm_theme key as every game (theme-init.js).
//   2. A visitor who already holds a live session sees "Open your games" instead of "Create an
//      account", and no second "Sign in" button. This reads localStorage only and grants nothing:
//      the welcome page re-checks the session, and the server checks every request (api/_lib/auth.ts).
(function () {
  var toggle = document.getElementById('theme-toggle');
  if (toggle) {
    var label = function () {
      var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      toggle.textContent = next === 'light' ? 'Light mode' : 'Dark mode';
      toggle.title = 'Switch to ' + next + ' mode';
      return next;
    };
    label();
    toggle.addEventListener('click', function () {
      var next = label();
      try { localStorage.setItem('tm_theme', next); } catch (e) {}
      document.documentElement.dataset.theme = next;
      document.documentElement.style.colorScheme = next;
      label();
    });
  }

  // The same expiry rules as the welcome page's session check (portal.js): a token whose exp has
  // passed, or 60 minutes idle, counts as signed out.
  function signedIn() {
    try {
      var token = localStorage.getItem('tm_token');
      if (!token) return false;
      var payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now()) return false;
      var last = Number(localStorage.getItem('tm_last_active'));
      return !!last && Date.now() - last <= 60 * 60 * 1000;
    } catch (e) {
      return false;
    }
  }
  if (!signedIn()) return;
  var links = document.querySelectorAll('[data-signed-in-href]');
  for (var i = 0; i < links.length; i++) {
    links[i].setAttribute('href', links[i].getAttribute('data-signed-in-href'));
    links[i].textContent = links[i].getAttribute('data-signed-in-text');
  }
  var hide = document.querySelectorAll('[data-signed-in-hide]');
  for (var j = 0; j < hide.length; j++) hide[j].hidden = true;
})();
