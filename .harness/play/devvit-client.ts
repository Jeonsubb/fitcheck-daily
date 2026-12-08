// Stand-in for @devvit/web/client in the offline play build.
export const showToast = (t: string) => {
  const el = document.createElement('div');
  el.textContent = t;
  el.style.cssText =
    'position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:#2b211c;color:#f7f2e8;padding:8px 14px;font:13px Courier New,monospace;z-index:99;max-width:86vw;text-align:center';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2600);
};
export const navigateTo = (_url: string) =>
  showToast('On Reddit this opens the comment, where upvotes count.');
export const requestExpandedMode = () => undefined;
