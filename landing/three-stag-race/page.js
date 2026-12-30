// The Three Stag Race page's one script. External because the Content-Security-Policy forbids
// inline scripts (vercel.json).
//
// Four jobs, all presentational:
//   1. The light/dark toggle, on the same tm_theme key as every game (theme-init.js).
//   2. "Find your first game": two questions, one recommendation. Without this script the page
//      shows the same advice as a plain list instead.
//   3. "Know someone who would enjoy these?": copy the link, or open an email with it.
//   4. A visitor who already holds a live session sees "Open your games" instead of "Create an
//      account". This reads localStorage only and grants nothing: the welcome page re-checks the
//      session, and the server checks every request (api/_lib/auth.ts).
(function () {
  var root = document.documentElement;
  root.classList.add('js');

  // --- 1. Light or dark ----------------------------------------------------------------------
  var toggle = document.getElementById('theme-toggle');
  function themeLabel() {
    var next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    toggle.textContent = next === 'light' ? 'Light mode' : 'Dark mode';
    toggle.title = 'Switch to ' + next + ' mode';
    return next;
  }
  if (toggle) {
    themeLabel();
    toggle.addEventListener('click', function () {
      var next = themeLabel();
      try { localStorage.setItem('tm_theme', next); } catch (e) {}
      root.dataset.theme = next;
      root.style.colorScheme = next;
      themeLabel();
      showPick();
    });
  }

  // --- 4. Signed in already? (same expiry rules as the welcome page, portal.js) --------------
  function signedIn() {
    try {
      var token = localStorage.getItem('tm_token');
      if (!token) return false;
      var payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now()) return false;
      var last = Number(localStorage.getItem('tm_last_active'));
      return payload.rem === 1 || !!last && Date.now() - last <= 60 * 60 * 1000;
    } catch (e) {
      return false;
    }
  }
  var member = signedIn();
  if (member) {
    var links = document.querySelectorAll('[data-signed-in-href]');
    for (var i = 0; i < links.length; i++) {
      links[i].setAttribute('href', links[i].getAttribute('data-signed-in-href'));
      links[i].textContent = links[i].getAttribute('data-signed-in-text');
    }
    var hide = document.querySelectorAll('[data-signed-in-hide]');
    for (var j = 0; j < hide.length; j++) hide[j].hidden = true;
  }

  // --- 2. Find your first game ----------------------------------------------------------------
  var GAMES = {
    tea_race: { name: 'The Tea Race', img: 'tea-race', path: '/tea-race/' },
    steady_eddie: { name: 'Steady Eddie', img: 'steady-eddie', path: '/steady-eddie/' },
    thrash_margin: { name: 'Thrash Margin', img: 'thrash-margin', path: '/thrash-margin/' },
    niccolo: { name: 'Banco di Niccolò', img: 'niccolo', path: '/niccolo/' },
    house_niccolo: { name: 'The House of Niccolò', img: 'house-of-niccolo', path: '/house/' },
    fireline: { name: 'Fireline', img: 'fireline', path: '/fireline/' },
    mahjong: { name: 'Mahjong', img: 'mahjong', path: '/mahjong/' },
    bird_bastard: { name: 'Rise of The Bird and The Bastard', img: 'bird-and-bastard', path: '/bird-and-bastard/' },
  };
  // taste -> time -> [game, why, also]
  var ADVICE = {
    race: {
      quick: ['tea_race', 'The quickest of the games to pick up. One race fits in a coffee break, and you will know within a few minutes whether it is your sort of thing.', 'Enjoy it? Steady Eddie is the same idea on British roads.'],
      evening: ['tea_race', 'Buy a cargo, pick a route and race the other captains home. Only the first two ships in are paid, so every shortcut is a gamble.', 'For a second evening, try Steady Eddie: the same race, from Kent to Warrington.'],
      long: ['steady_eddie', 'Race rival hauliers to land loads first, from tomatoes into Kent to a flatpack run to Warrington, with a share market that decides who comes out on top. Familiar places make it oddly satisfying.', 'Its older sibling, The Tea Race, is the same race at sea.'],
    },
    build: {
      quick: ['thrash_margin', 'Build settlements, raise an army and take the map. It saves after every move, so a few turns at a time works perfectly well.', 'Want it in real time instead? Try Fireline.'],
      evening: ['thrash_margin', 'Settlers-style building meets Risk-style conquest. Every soldier costs gold to raise and food to keep, so you win the war by winning the economy first.', 'Want a bigger empire? The House of Niccolò runs from Bruges to Timbuktu.'],
      long: ['bird_bastard', 'Six households in the Lake District in 1345, and every log and sack carried along a path you laid. Eight chapters take you to Bosworth, and after that there are dales with no end to them. The one to get lost in.', 'Rather build an empire than a village? The House of Niccolò runs from Bruges to Timbuktu.'],
    },
    history: {
      quick: ['niccolo', 'Buy and sell, lend and borrow across fifteenth-century Europe, a week at a time. Stop whenever you like; the bank will wait for you.', 'When you are ready for more, The House of Niccolò carries the story on.'],
      evening: ['niccolo', 'Trade, credit and intelligence in 1460s Bruges. Pay for news before your rivals hear it, and watch out for the loan that looks generous.', 'The House of Niccolò is the same world, bigger and in real time.'],
      long: ['house_niccolo', 'The big one in the Niccolò series: twenty-four years of a merchant house, from Bruges to Timbuktu, across eight chapters.', 'Start with Banco di Niccolò if you would like a gentler way in, or try Rise of The Bird and The Bastard for history with more mud on it.'],
    },
    battle: {
      quick: ['fireline', 'Real-time strategy in the old style. A skirmish on a small map is a short, sharp fight with a guided tour to get you going.', 'Prefer to think between moves? Thrash Margin is turn by turn.'],
      evening: ['fireline', 'Build a base, harvest ore, keep the power on and send tanks, rocket infantry and artillery against the Ashen Combine.', 'Prefer to think between moves? Thrash Margin is turn by turn.'],
      long: ['fireline', 'A fourteen-mission campaign against the Ashen Combine, plus skirmishes on maps from small to enormous. Plenty to get stuck into.', 'For a slower kind of war, try Thrash Margin.'],
    },
    tiles: {
      quick: ['mahjong', 'Seven short lessons and a coach who explains every discard, claim and score. A hand or a lesson fits neatly into ten minutes.', 'For something a little livelier, try The Tea Race.'],
      evening: ['mahjong', 'Hong Kong mahjong against three computer players, with a coach at your shoulder until you no longer need one.', 'For something a little livelier, try The Tea Race.'],
      long: ['mahjong', 'Learn it properly, from your first hand to reading the table. The coach stays with you as long as you want it.', 'For a slower, thinking game, try Banco di Niccolò.'],
    },
  };
  var answers = { taste: null, time: null };
  var groups = document.querySelectorAll('.chips[data-question]');
  for (var g = 0; g < groups.length; g++) {
    (function (group) {
      var question = group.getAttribute('data-question');
      group.addEventListener('click', function (e) {
        var chip = e.target.closest ? e.target.closest('.chip') : null;
        if (!chip) return;
        var chips = group.querySelectorAll('.chip');
        for (var c = 0; c < chips.length; c++) chips[c].setAttribute('aria-pressed', chips[c] === chip ? 'true' : 'false');
        answers[question] = chip.getAttribute('data-value');
        showPick();
      });
    })(groups[g]);
  }
  function showPick() {
    var pick = document.getElementById('pick');
    if (!pick || !answers.taste) return;
    var row = ADVICE[answers.taste][answers.time || 'evening'];
    var game = GAMES[row[0]];
    var mode = root.dataset.theme === 'dark' ? 'dark' : 'light';
    document.getElementById('pick-img').src = '/img/' + game.img + '-' + mode + '.webp';
    document.getElementById('pick-name').textContent = game.name;
    document.getElementById('pick-why').textContent = row[1];
    document.getElementById('pick-also').textContent = row[2];
    var go = document.getElementById('pick-go');
    if (member) {
      go.href = game.path;
      go.textContent = 'Play ' + game.name;
    } else {
      // Signing up from a pick lands the new player in that game, not on the list of all of them.
      go.href = '/thrash-margin/login?mode=register&next=' + encodeURIComponent(game.path);
      go.textContent = 'Create a free account and play';
    }
    pick.hidden = false;
  }

  // --- 3. Pass it on --------------------------------------------------------------------------
  var share = document.getElementById('share');
  if (share) {
    var url = window.location.origin + '/three-stag-race/';
    var subject = 'Some games I think you would enjoy';
    var body = 'I have been playing these and thought of you. They are free, play in the browser, and every one has a guided first game. Start with The Tea Race.\n\n' + url;
    document.getElementById('email-link').href = 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    var copy = document.getElementById('copy-link');
    var copied = document.getElementById('copied');
    copy.addEventListener('click', function () {
      function done(ok) { copied.textContent = ok ? 'Link copied. Paste it wherever you talk to them.' : 'Copy this link: ' + url; }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(false); });
      } else {
        done(false);
      }
    });
    share.hidden = false;
  }
})();
