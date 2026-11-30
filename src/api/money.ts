// Format server decimal strings without converting them to floating point.
export function decimalMoney(value: string | number) {
 const text=String(value),match=/^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(text);
 if(!match)return text;
 return `${match[1]}${match[2].replace(/\B(?=(\d{3})+(?!\d))/g,',')}.${(match[3]||'').padEnd(2,'0')}`;
}
