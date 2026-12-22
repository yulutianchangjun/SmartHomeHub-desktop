<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useMessage } from 'naive-ui'
import { Link2, ScanLine, ShieldCheck } from '@lucide/vue'
import { friendlyError } from '@/services/http'
import { useDevicesStore } from '@/stores/devices'
import type { DeviceBinding } from '@/types/contracts'

const props = defineProps<{ show: boolean }>()
const emit = defineEmits<{
  (e: 'update:show', value: boolean): void
  (e: 'bound', binding: DeviceBinding): void
}>()

const devices = useDevicesStore()
const message = useMessage()
const sn = ref('')
const error = ref('')

const visible = computed({
  get: () => props.show,
  set: (value: boolean) => emit('update:show', value),
})

watch(
  () => props.show,
  (show) => {
    if (show) {
      sn.value = ''
      error.value = ''
    }
  },
)

function normalizeSn(value: string): string {
  return value.trim().toUpperCase()
}

async function submit() {
  const value = normalizeSn(sn.value)
  if (!value) {
    error.value = '请输入设备标签或屏幕上的 SN。'
    return
  }
  if (value.length < 4 || value.length > 64) {
    error.value = 'SN 应为 4–64 个字符，请核对设备标签。'
    return
  }
  error.value = ''
  try {
    const binding = await devices.bindDevice(value)
    message.success(`设备 ${binding.sn} 已绑定`)
    emit('bound', binding)
    visible.value = false
  } catch (caught) {
    error.value = friendlyError(caught)
  }
}
</script>

<template>
  <n-modal
    v-model:show="visible"
    preset="card"
    title="绑定设备"
    :bordered="false"
    style="width: min(92vw, 500px)"
  >
    <div class="bind-intro">
      <span class="bind-icon"><Link2 :size="21" /></span>
      <div>
        <p class="bind-lead">输入设备的 SN 后即可将它加入你的账户。</p>
        <p class="bind-hint">SN 位于设备标签上，也可在设备启动后的 OLED 屏幕中查看。</p>
      </div>
    </div>

    <label class="bind-label" for="bind-sn-input">设备 SN</label>
    <n-input
      id="bind-sn-input"
      v-model:value="sn"
      size="large"
      placeholder="例如 SHH-D543B5E57DA6"
      :disabled="devices.bindingSubmitting"
      :status="error ? 'error' : undefined"
      :maxlength="64"
      clearable
      autofocus
      @keydown.enter.prevent="submit"
    >
      <template #prefix><ScanLine :size="17" /></template>
    </n-input>
    <p v-if="error" class="bind-error" role="alert">{{ error }}</p>

    <div class="bind-notes">
      <p><ShieldCheck :size="15" /> 绑定后，该设备会出现在你的设备列表中。</p>
      <p>首次绑定请确保设备已通电并连接网络；管理员可见全部设备，普通成员只能看到自己绑定的设备。</p>
    </div>

    <div class="bind-actions">
      <n-button secondary :disabled="devices.bindingSubmitting" @click="visible = false">取消</n-button>
      <n-button type="primary" :loading="devices.bindingSubmitting" @click="submit">确认绑定</n-button>
    </div>
  </n-modal>
</template>

<style scoped>
.bind-intro {
  display: flex;
  gap: 14px;
  align-items: flex-start;
  padding: 14px;
  border-radius: 16px;
  background: rgba(84, 212, 174, 0.09);
  border: 1px solid rgba(84, 212, 174, 0.2);
  margin-bottom: 20px;
}
.bind-icon {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  flex: 0 0 auto;
  border-radius: 13px;
  color: #0c4337;
  background: #8ee9cb;
}
.bind-lead {
  margin: 0 0 4px;
  font-weight: 700;
  font-size: 14px;
}
.bind-hint {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.6;
}
.bind-label {
  display: block;
  margin-bottom: 8px;
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
  letter-spacing: 0.04em;
}
.bind-error {
  margin: 8px 0 0;
  color: #d04a4a;
  font-size: 12px;
}
.bind-notes {
  margin-top: 16px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.65;
}
.bind-notes p {
  margin: 4px 0;
}
.bind-notes p:first-child {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--text);
  font-weight: 600;
}
.bind-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 22px;
}
</style>
