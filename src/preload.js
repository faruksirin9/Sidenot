// Pencerelerle ana süreç arasındaki güvenli köprü
const { contextBridge, ipcRenderer } = require('electron');

const on = (ch, cb) => ipcRenderer.on(ch, (e, ...a) => cb(...a));

contextBridge.exposeInMainWorld('api', {
  getData: () => ipcRenderer.invoke('data:get'),
  saveData: d => ipcRenderer.send('data:set', d),
  onData: cb => on('data:updated', cb),

  getSettings: () => ipcRenderer.invoke('settings:get'),
  listFonts: fresh => ipcRenderer.invoke('fonts:list', !!fresh),
  setSetting: (k, v) => ipcRenderer.send('settings:set', k, v),
  onSettings: cb => on('settings', cb),
  onToast: cb => on('toast', cb),

  getLayout: () => ipcRenderer.invoke('layout:get'),
  onLayout: cb => on('layout', cb),

  action: name => ipcRenderer.send('action', name),

  setIgnore: v => ipcRenderer.send('dock:ignore', v),
  focus: () => ipcRenderer.invoke('dock:focus'),
  raise: () => ipcRenderer.send('dock:raise'),
  release: () => ipcRenderer.send('dock:release'),
  dragStart: rect => ipcRenderer.send('dock:dragStart', rect),
  dragEnd: () => ipcRenderer.send('dock:dragEnd'),
  onBlur: cb => on('dock:blur', cb),
  onCursor: cb => on('cursor', cb),
  onToggle: cb => on('dock:toggle', cb),

  // resimler
  saveImage: (bytes, ext) => ipcRenderer.invoke('img:save', bytes, ext),
  clipboardImage: () => ipcRenderer.invoke('img:clipboard'),
  openRef: src => ipcRenderer.send('ref:open', src),
  onShrink: cb => { on('img:shrink', cb); ipcRenderer.send('img:shrinkReady'); },
  shrunk: (id, r) => ipcRenderer.send('img:shrunk', id, r),

  // resim penceresi
  onRefState: cb => on('ref:state', cb),
  refNatural: (w, h) => ipcRenderer.send('ref:natural', w, h),
  refClose: () => ipcRenderer.send('ref:close'),

  // yapışkan notlar, pano, linkler
  openSticky: (noteId, space) => ipcRenderer.send('sticky:open', noteId, space),
  stickyEditing: (noteId, on) => ipcRenderer.send('sticky:editing', noteId, !!on),
  onStickyLock: cb => on('sticky:lock', cb),
  onStickyDenied: cb => on('sticky:denied', cb),
  onStickyImage: cb => on('sticky:imgReady', cb),
  onStickyInit: cb => on('sticky:init', cb),
  stickyUpdate: (noteId, patch) => ipcRenderer.send('sticky:update', noteId, patch),
  stickyClose: () => ipcRenderer.send('sticky:close'),
  copyText: text => ipcRenderer.invoke('clip:write', text),

  // pano (Yapılacak / Yapılıyor / Bitti): panelin kendisi pano kipinde
  openBoard: (space, tabId) => ipcRenderer.send('board:open', space, tabId),
  boardShow: tabId => ipcRenderer.send('board:show', tabId),
  boardSync: ops => ipcRenderer.send('board:sync', ops),
  boardChrome: c => ipcRenderer.send('board:chrome', c),

  // ekip: ekrana yapışkan not, not geçmişi
  companySendSticky: (uid, noteId) => ipcRenderer.invoke('company:sendSticky', uid, noteId),
  companyHistory: noteId => ipcRenderer.invoke('company:history', noteId),
  companyHistoryMark: noteId => ipcRenderer.send('company:historyMark', noteId),

  // ikonlar (sanatçıyla çalışma)
  iconsGet: () => ipcRenderer.invoke('icons:get'),
  onIcons: cb => on('icons:data', cb),
  onIconReveal: cb => on('icons:reveal', cb),
  onIconFolder: cb => on('icons:folder', cb),
  onIconProgress: cb => on('icons:progress', cb),
  iconPatch: (id, fields) => ipcRenderer.send('icons:patch', id, fields),
  iconGroupColor: (name, color) => ipcRenderer.send('icons:groupColor', name, color),
  iconCreate: fields => ipcRenderer.invoke('icons:create', fields),
  iconDelete: id => ipcRenderer.send('icons:delete', id),
  iconTrashGet: () => ipcRenderer.invoke('icons:trash'),
  iconRestore: id => ipcRenderer.invoke('icons:restore', id),
  iconPurge: ids => ipcRenderer.invoke('icons:purge', ids),
  iconChat: (id, text, images) => ipcRenderer.send('icons:chat', id, text, images),
  iconChatDelete: (id, mid) => ipcRenderer.send('icons:chatDelete', id, mid),
  iconChatRestore: (id, m) => ipcRenderer.send('icons:chatRestore', id, m),
  iconUpload: (id, bytes, name, type) => ipcRenderer.invoke('icons:upload', id, bytes, name, type),
  iconFileDelete: (id, fid) => ipcRenderer.invoke('icons:fileDelete', id, fid),
  iconFileRestore: (id, fid) => ipcRenderer.invoke('icons:fileRestore', id, fid),
  iconPickUpload: id => ipcRenderer.invoke('icons:pickUpload', id),
  iconOpenFile: (id, fid) => ipcRenderer.invoke('icons:openFile', id, fid),
  iconFolder: () => ipcRenderer.invoke('icons:folder'),
  iconPickFolder: () => ipcRenderer.invoke('icons:pickFolder'),
  iconOpenFolder: () => ipcRenderer.send('icons:openFolder'),
  iconImport: () => ipcRenderer.invoke('icons:import'),
  iconRefFolder: group => ipcRenderer.invoke('icons:refFolder', group),

  // İkonlarım (kişisel, Google Drive'da)
  googleStatus: () => ipcRenderer.invoke('google:status'),
  googleConnect: () => ipcRenderer.invoke('google:connect'),
  googleDisconnect: () => ipcRenderer.invoke('google:disconnect'),
  onPiconStatus: cb => on('picons:status', cb),
  onPicons: cb => on('picons:data', cb),
  onPiconImgReady: cb => on('picons:imgReady', cb),
  piconsGet: () => ipcRenderer.invoke('picons:get'),
  piconPatch: (id, fields) => ipcRenderer.send('picons:patch', id, fields),
  piconGroupColor: (name, color) => ipcRenderer.send('picons:groupColor', name, color),
  piconCreate: fields => ipcRenderer.invoke('picons:create', fields),
  piconDelete: id => ipcRenderer.send('picons:delete', id),
  piconTrashGet: () => ipcRenderer.invoke('picons:trash'),
  piconRestore: id => ipcRenderer.invoke('picons:restore', id),
  piconPurge: ids => ipcRenderer.invoke('picons:purge', ids),
  piconChat: (id, text, images) => ipcRenderer.send('picons:chat', id, text, images),
  piconChatDelete: (id, mid) => ipcRenderer.send('picons:chatDelete', id, mid),
  piconChatRestore: (id, m) => ipcRenderer.send('picons:chatRestore', id, m),
  piconImage: (bytes, ext) => ipcRenderer.invoke('picons:image', bytes, ext),
  piconUpload: (id, bytes, name) => ipcRenderer.invoke('picons:upload', id, bytes, name),
  piconFileDelete: (id, fid) => ipcRenderer.invoke('picons:fileDelete', id, fid),
  piconFileRestore: (id, fid) => ipcRenderer.invoke('picons:fileRestore', id, fid),
  piconPickUpload: id => ipcRenderer.invoke('picons:pickUpload', id),
  piconOpenFile: (id, fid) => ipcRenderer.invoke('picons:openFile', id, fid),
  piconSyncNow: () => ipcRenderer.send('picons:syncNow'),

  // hatırlatıcı
  setReminder: (space, noteId, at) => ipcRenderer.send('reminder:set', space, noteId, at),
  getReminders: () => ipcRenderer.invoke('reminders:get'),
  onReminders: cb => on('reminders', cb),
  onReveal: cb => on('dock:reveal', cb),
  openLink: url => ipcRenderer.send('link:open', url),

  // otomatik güncelleme
  checkUpdates: () => ipcRenderer.send('update:check'),
  installUpdate: () => ipcRenderer.send('update:install'),
  onUpdateReady: cb => on('update:ready', cb),

  // şirket notları
  companyGet: () => ipcRenderer.invoke('company:get'),
  companyConfigure: (text, name) => ipcRenderer.invoke('company:configure', text, name),
  companyJoin: name => ipcRenderer.invoke('company:join', name),
  companyToKeyMode: name => ipcRenderer.invoke('company:toKeyMode', name),
  companyDisconnect: () => ipcRenderer.invoke('company:disconnect'),
  companySignIn: (email, password) => ipcRenderer.invoke('company:signIn', { email, password }),
  companySignUp: (email, password, name) => ipcRenderer.invoke('company:signUp', { email, password, name }),
  companySignOut: () => ipcRenderer.invoke('company:signOut'),
  companySendVerification: () => ipcRenderer.invoke('company:sendVerification'),
  companyResetPassword: email => ipcRenderer.invoke('company:resetPassword', email),
  companyRetry: () => ipcRenderer.invoke('company:retry'),
  companySetName: name => ipcRenderer.invoke('company:setName', name),
  companySave: ui => ipcRenderer.send('company:save', ui),
  companyLock: id => ipcRenderer.invoke('company:lock', id),
  companyUnlock: id => ipcRenderer.send('company:unlock', id),
  companyMembers: () => ipcRenderer.invoke('company:members'),
  companyAddMember: email => ipcRenderer.invoke('company:addMember', email),
  companyRemoveMember: key => ipcRenderer.invoke('company:removeMember', key),
  onCompanyData: cb => on('company:data', cb),
  companyImage: (bytes, ext) => ipcRenderer.invoke('company:img', bytes, ext),
  companyClipboardImage: () => ipcRenderer.invoke('company:imgClipboard'),
  onCompanyImage: cb => on('company:imgReady', cb),
  onCompanyStatus: cb => on('company:status', cb),
  onCompanyLocks: cb => on('company:locks', cb),
  onCompanyPresence: cb => on('company:presence', cb),

  quickAdd: (tabId, text) => ipcRenderer.send('quick:add', { tabId, text }),
  quickClose: () => ipcRenderer.send('quick:close'),
  onQuickOpen: cb => on('quick:open', cb)
});
