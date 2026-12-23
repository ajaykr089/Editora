import { renderIconSvg, type IconName } from '@editora/icons';

const menu: Array<{ label: string; icon: IconName }> = [
  { label: 'Orders', icon: 'order' },
  { label: 'Settings', icon: 'settings' },
  // { label: 'Reports', icon: 'reprot' },  // error: Type '"reprot"' is not assignable to type 'IconName'. Did you mean '"report"'?
];

document.getElementById('editor')!.innerHTML = menu.map((item) => `<p>${renderIconSvg(item.icon)} ${item.label}</p>`).join('');
