// 優先度低めの細かいメモ:
// ・varは使わず, なるべくconst, letで変数を定義
//   過去に使っていたvarはconstやletに変更予定

window.choicesOptions = {
  placeholder: false,
  placeholderValue: window.translate.common.choices.placeholderValue,
  searchPlaceholderValue: window.translate.common.choices.searchPlaceholderValue,
  loadingText: 'Loading...',
  noResultsText: window.translate.common.choices.noResultsText,
  noChoicesText: window.translate.common.choices.noChoicesText,
  itemSelectText: '',
  uniqueItemText: window.translate.common.choices.uniqueItemText,
  customAddItemText: window.translate.common.choices.customAddItemText,
  classNames: {},
  searchResultLimit: -1, // 検索全件表示
  shouldSort: false,
  fuseOptions: {
    threshold: 0.2, // あいまい閾値
    getFn: (obj, path) => {
      // ひらがなカタカナ対応
      const value = obj[path];
      const hira = KanaToHira(value);
      const kana = HiraToKana(value);
      return [hira, kana];
    },
  },
};

// テーマ適用 (DOM読込前に行う)
(function () {
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)');
  const storedTheme = localStorage.getItem('theme') ?? 'auto';

  const getTheme = (mode) => (mode === 'auto' ? (prefersDark.matches ? 'dark' : 'light') : mode);
  const applyTheme = (mode) => {
    document.documentElement.setAttribute('data-bs-theme', getTheme(mode));
  };

  // 初期適用
  applyTheme(storedTheme);

  // ブラウザテーマ変更時
  prefersDark.addEventListener('change', () => {
    if ((localStorage.getItem('theme') ?? 'auto') === 'auto') {
      applyTheme('auto');
    }
  });

  // ユーザー操作による変更
  document.addEventListener('DOMContentLoaded', () => {
    const selector = document.getElementById('theme-mode');
    if (!selector) return;

    selector.value = storedTheme;
    selector.addEventListener('change', (e) => {
      const mode = e.target.value;
      localStorage.setItem('theme', mode);
      applyTheme(mode);
    });
  });
})();

document.addEventListener('DOMContentLoaded', () => {
  // 言語切替時にクエリパラメータを保持
  const langSwitchLinks = document.querySelectorAll('#lang-switch .lang-switch-link');
  langSwitchLinks.forEach((link) => {
    const url = new URL(link.href);
    url.search = window.location.search;
    link.href = url.toString();
  });

  // ナビゲーションバーのスクロール時制御
  const navbar = document.getElementById('navbar');
  if (navbar) {
    let lastScrollY = window.scrollY;
    window.addEventListener(
      'scroll',
      () => {
        const currentScrollY = window.scrollY;
        if (currentScrollY > lastScrollY && currentScrollY > navbar.offsetHeight) {
          // 下スクロール：非表示
          navbar.classList.add('navbar-hidden');
        } else {
          // 上スクロール：表示
          navbar.classList.remove('navbar-hidden');
        }
        lastScrollY = currentScrollY;
      },
      { passive: true },
    );
  }
});

/**
 * ローディング解除
 */
function hideLoading() {
  const loadingElement = document.querySelector('.loading');
  if (loadingElement) {
    const duration = 300;
    loadingElement.style.transition = `opacity ${duration}ms`;
    loadingElement.style.opacity = 1;
    requestAnimationFrame(() => {
      loadingElement.style.opacity = 0;
    });
    setTimeout(() => {
      if (loadingElement.parentNode) loadingElement.remove();
    }, duration);
  } else {
    console.error('loadingElement not found');
  }
}
