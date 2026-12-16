export const groups = ['Levels', 'Graphics', 'Clips', 'Music', 'Sounds', 'Movies', 'Models', 'Data', 'Files']
const api = import.meta.env?.MODE === 'pages' ? import.meta.env.BASE_URL + '__disc/' : '/api/'
export const url = (a, k) => api + a.id + '/' + k
export const isAudio = (a) => a.group === 'Music' || a.group === 'Sounds'
export const rank = (a) => a.rank + ' ' + String(a.number).padStart(2, '0')
export const bytes = (n) =>
  n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB'
export const stamp = (n) =>
  n < 4 ? n.toFixed(2) + ' s' : Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0')
