import { createRouter, createWebHashHistory } from 'vue-router'
import { useSessionStore } from '@renderer/stores/session'

import HomeView from '@renderer/views/HomeView.vue'
import FrameView from '@renderer/views/FrameView.vue'
import CopiesView from '@renderer/views/CopiesView.vue'
import CaptureView from '@renderer/views/CaptureView.vue'
import SelectView from '@renderer/views/SelectView.vue'
import FilterView from '@renderer/views/FilterView.vue'
import DoneView from '@renderer/views/DoneView.vue'
import AdminView from '@renderer/views/AdminView.vue'

declare module 'vue-router' {
  interface RouteMeta {
    /** 오래 가만히 있으면 처음 화면으로 돌아가는 화면인지 */
    idle?: boolean
  }
}

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', name: 'home', component: HomeView },
    { path: '/frame', name: 'frame', component: FrameView, meta: { idle: true } },
    { path: '/copies', name: 'copies', component: CopiesView, meta: { idle: true } },
    { path: '/capture', name: 'capture', component: CaptureView, meta: { idle: true } },
    { path: '/select', name: 'select', component: SelectView, meta: { idle: true } },
    { path: '/filter', name: 'filter', component: FilterView, meta: { idle: true } },
    { path: '/done', name: 'done', component: DoneView },
    { path: '/admin', name: 'admin', component: AdminView },
    { path: '/:pathMatch(.*)*', redirect: '/' }
  ]
})

// 필요한 단계를 건너뛰고 들어오면(새로고침, 화면 재시작 등) 처음으로 돌려보낸다
router.beforeEach((to) => {
  const s = useSessionStore()
  const frame = s.frame
  switch (to.name) {
    case 'copies':
    case 'capture':
      return frame ? true : '/'
    case 'select':
      return frame && s.shots.length >= frame.photoCount ? true : '/'
    case 'filter':
      return frame && s.selected.length === frame.photoCount ? true : '/'
    case 'done':
      return frame && s.id && s.selected.length === frame.photoCount ? true : '/'
    default:
      return true
  }
})

export default router
