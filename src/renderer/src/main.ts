import './assets/main.css'

import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { logError } from './lib/log'

window.addEventListener('error', (e) => logError('window.error', e.error ?? e.message))
window.addEventListener('unhandledrejection', (e) => logError('unhandledrejection', e.reason))

// 키오스크: 우클릭 메뉴, 드래그, Ctrl+휠 확대 막기
window.addEventListener('contextmenu', (e) => e.preventDefault())
window.addEventListener('dragstart', (e) => e.preventDefault())
window.addEventListener('wheel', (e) => e.ctrlKey && e.preventDefault(), { passive: false })

const app = createApp(App)
app.config.errorHandler = (err, _instance, info) => logError(`Vue 오류 (${info})`, err)
app.use(createPinia())
app.use(router)
app.mount('#app')
