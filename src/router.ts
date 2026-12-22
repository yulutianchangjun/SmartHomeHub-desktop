import { createRouter, createWebHashHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import AppShell from '@/components/AppShell.vue'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/LoginView.vue'),
      meta: { public: true, title: '登录' },
    },
    {
      path: '/',
      component: AppShell,
      meta: { requiresAuth: true },
      children: [
        { path: '', redirect: { name: 'dashboard' } },
        {
          path: 'dashboard',
          name: 'dashboard',
          component: () => import('@/views/DashboardView.vue'),
          meta: { requiresAuth: true, title: '运行总览', eyebrow: 'OVERVIEW', description: '一屏掌握环境、设备与自动化状态' },
        },
        {
          path: 'environment',
          name: 'environment',
          component: () => import('@/views/EnvironmentView.vue'),
          meta: { requiresAuth: true, title: '环境监测', eyebrow: 'ENVIRONMENT', description: '传感器实时读数与变化趋势' },
        },
        {
          path: 'control',
          name: 'control',
          component: () => import('@/views/ControlView.vue'),
          meta: { requiresAuth: true, title: '设备控制', eyebrow: 'DEVICE CONTROL', description: '手动调节执行器并查看指令回执' },
        },
        {
          path: 'history',
          name: 'history',
          component: () => import('@/views/HistoryView.vue'),
          meta: { requiresAuth: true, title: '历史数据', eyebrow: 'HISTORY', description: '按指标回看环境变化' },
        },
        {
          path: 'automation',
          name: 'automation',
          component: () => import('@/views/AutomationView.vue'),
          meta: { requiresAuth: true, title: '自动化', eyebrow: 'AUTOMATION', description: '让环境按照你的规则自动响应' },
        },
        {
          path: 'automation/new',
          name: 'automation-new',
          component: () => import('@/views/AutomationEditorView.vue'),
          meta: { requiresAuth: true, title: '新建规则', eyebrow: 'AUTOMATION', description: '定义触发条件与执行动作' },
        },
        {
          path: 'automation/:ruleId/edit',
          name: 'automation-edit',
          component: () => import('@/views/AutomationEditorView.vue'),
          meta: { requiresAuth: true, title: '编辑规则', eyebrow: 'AUTOMATION', description: '调整触发条件与执行动作' },
        },
        {
          path: 'settings',
          name: 'settings',
          component: () => import('@/views/SettingsView.vue'),
          meta: { requiresAuth: true, title: '设置', eyebrow: 'SETTINGS', description: '账户、外观与设备配置' },
        },
        {
          path: 'operations',
          name: 'operations',
          component: () => import('@/views/OperationLogsView.vue'),
          meta: { requiresAuth: true, adminOnly: true, title: '操作日志', eyebrow: 'ADMINISTRATION', description: '管理操作审计记录' },
        },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: { name: 'dashboard' } },
  ],
})

router.beforeEach(async (to) => {
  const auth = useAuthStore()
  if (auth.phase === 'booting') await auth.restore()

  if (to.meta.requiresAuth && !auth.isAuthenticated) {
    return { name: 'login', query: to.fullPath && to.fullPath !== '/' ? { redirect: to.fullPath } : {} }
  }
  if (to.name === 'login' && auth.isAuthenticated) return { name: 'dashboard' }
  if (to.meta.adminOnly && !auth.isAdmin) return { name: 'dashboard', query: { denied: 'admin' } }
  return true
})

export default router
