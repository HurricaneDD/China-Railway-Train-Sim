<script setup lang="ts">
import { computed, ref } from 'vue';
import { APP_CONFIG } from '../config';
import { dateFromParts, daysInMonth, formatDateTime, normalizeTimeOptions, partsFromDate, type TimeOptions, type TimeParts } from '../core/time';

const props = defineProps<{ useRealTime: boolean; dayNight: boolean; timeValue: number }>();
const emit = defineEmits<{ close: []; apply: [value: TimeOptions] }>();

const useRealTime = ref(props.useRealTime);
const dayNight = ref(props.dayNight);
const draft = ref<TimeParts>(partsFromDate(props.timeValue));
const error = ref('');

const locked = computed(() => useRealTime.value);
const yearMin = APP_CONFIG.time.minYear;
const yearMax = APP_CONFIG.time.maxYear;
const monthDays = computed(() => daysInMonth(draft.value.year || yearMin, draft.value.month || 1));
const parsed = computed(() => dateFromParts(draft.value));
const preview = computed(() => {
  if (useRealTime.value) return formatDateTime(Date.now());
  return parsed.value ? formatDateTime(parsed.value.getTime()) : '';
});

function setRealTime(value: boolean): void {
  const wasRealTime = useRealTime.value;
  useRealTime.value = value;
  if (value) dayNight.value = true;
  // 关闭现实时间后解锁并显示当前时刻，避免应用时跳回打开弹窗时的旧时间。
  else if (wasRealTime) draft.value = partsFromDate(Date.now());
  error.value = '';
}

function setDayNight(value: boolean): void {
  const wasRealTime = useRealTime.value;
  dayNight.value = value;
  // 关闭昼夜更替时，现实时间也必须同步关闭。
  if (!value) {
    useRealTime.value = false;
    if (wasRealTime) draft.value = partsFromDate(Date.now());
  }
  error.value = '';
}

function setNow(): void {
  if (locked.value) return;
  draft.value = partsFromDate(Date.now());
  error.value = '';
}

function clampDraft(): void {
  draft.value.year = Math.min(yearMax, Math.max(yearMin, Math.trunc(draft.value.year) || yearMin));
  draft.value.month = Math.min(12, Math.max(1, Math.trunc(draft.value.month) || 1));
  draft.value.day = Math.min(monthDays.value, Math.max(1, Math.trunc(draft.value.day) || 1));
  draft.value.hour = Math.min(23, Math.max(0, Math.trunc(draft.value.hour) || 0));
  draft.value.minute = Math.min(59, Math.max(0, Math.trunc(draft.value.minute) || 0));
  draft.value.second = Math.min(59, Math.max(0, Math.trunc(draft.value.second) || 0));
}

function apply(): void {
  if (locked.value) {
    emit('apply', normalizeTimeOptions({ useRealTime: true, dayNight: true, value: Date.now() }));
    return;
  }
  clampDraft();
  const date = dateFromParts(draft.value);
  if (!date) {
    error.value = '日期或时间无效，请检查年月日与时分秒';
    return;
  }
  emit('apply', normalizeTimeOptions({ useRealTime: false, dayNight: dayNight.value, value: date.getTime() }));
}
</script>

<template>
  <section class="panel time-dialog" role="dialog" aria-modal="true" aria-labelledby="time-title">
    <header class="panel-header">
      <div>
        <p class="eyebrow">TIME OF DAY · 世界时钟</p>
        <h2 id="time-title">时间设置</h2>
      </div>
      <button class="icon-button" aria-label="关闭时间设置" @click="$emit('close')">×</button>
    </header>

    <div class="time-dialog-body">
      <div class="setting-row">
        <div>
          <strong>使用现实时间</strong>
          <small>跟随浏览器所在时区的系统时钟；开启后自动开启昼夜更替，并锁定下方时间。</small>
        </div>
        <label class="switch">
          <input type="checkbox" :checked="useRealTime" aria-label="使用现实时间" @change="setRealTime(($event.target as HTMLInputElement).checked)" />
          <span />
        </label>
      </div>

      <div class="setting-row">
        <div>
          <strong>昼夜更替</strong>
          <small>时间自动前进，太阳位置和地球光照随之变化；关闭后时间冻结在当前时刻。</small>
        </div>
        <label class="switch">
          <input type="checkbox" :checked="dayNight" aria-label="昼夜更替" @change="setDayNight(($event.target as HTMLInputElement).checked)" />
          <span />
        </label>
      </div>

      <div class="time-fields" :class="{ locked }">
        <div class="time-fields-head">
          <strong>具体时间</strong>
          <button class="time-now" :disabled="locked" @click="setNow">现在</button>
        </div>
        <div class="time-grid">
          <label class="time-field year"><span>年</span><input v-model.number="draft.year" type="number" :min="yearMin" :max="yearMax" step="1" :disabled="locked" aria-label="年" /></label>
          <label class="time-field"><span>月</span><input v-model.number="draft.month" type="number" min="1" max="12" step="1" :disabled="locked" aria-label="月" /></label>
          <label class="time-field"><span>日</span><input v-model.number="draft.day" type="number" min="1" :max="monthDays" step="1" :disabled="locked" aria-label="日" /></label>
          <label class="time-field"><span>时</span><input v-model.number="draft.hour" type="number" min="0" max="23" step="1" :disabled="locked" aria-label="时" /></label>
          <label class="time-field"><span>分</span><input v-model.number="draft.minute" type="number" min="0" max="59" step="1" :disabled="locked" aria-label="分" /></label>
          <label class="time-field"><span>秒</span><input v-model.number="draft.second" type="number" min="0" max="59" step="1" :disabled="locked" aria-label="秒" /></label>
        </div>
        <p v-if="locked" class="time-lock-note">已开启“使用现实时间”，手动时间设置已锁定。关闭后即可重新选择年月日与时分秒。</p>
        <p v-else-if="error" class="time-error" role="alert">{{ error }}</p>
        <p v-else class="time-preview">将应用：<b>{{ preview || '—' }}</b><span v-if="dayNight"> · 昼夜更替中</span><span v-else> · 时间将保持静止</span></p>
      </div>
    </div>

    <footer class="time-dialog-actions">
      <button class="button button-ghost" @click="$emit('close')">取消</button>
      <button class="button button-primary" :disabled="!useRealTime && !parsed" @click="apply">应用</button>
    </footer>
  </section>
</template>
