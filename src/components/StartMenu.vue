<script setup lang="ts">
defineProps<{ hasSave: boolean; ready: boolean; backgroundHint?: string }>();
defineEmits<{ continue: []; new: []; saves: []; settings: [] }>();
</script>

<template>
  <main class="start-screen">
    <header class="start-header">
      <div class="brand-mark"><span>CR</span></div>
      <span>CHINA RAILWAY TRAIN SIM</span>
      <span class="version">DEMO 0.2</span>
    </header>
    <section class="hero">
      <div class="hero-copy">
        <h1>国铁列车<br /><strong>驾驶模拟器</strong></h1>
        <div class="menu-actions">
          <button class="button button-primary button-large" :disabled="!ready" @click="$emit('new')">
            <span>开始新游戏</span><b>↗</b>
          </button>
          <div class="menu-row">
            <button class="button button-ghost button-large" :disabled="!ready" @click="$emit('saves')">
              <span>存档管理</span>
            </button>
            <button class="button button-ghost button-large" :disabled="!hasSave || !ready" @click="$emit('continue')">
              <span>继续游戏</span><small>{{ hasSave ? '恢复最近进度' : '暂无有效存档' }}</small>
            </button>
          </div>
          <button class="button button-ghost button-large" :disabled="!ready" @click="$emit('settings')">
            <span>游戏设置</span>
          </button>
        </div>
      </div>
    </section>
    <footer class="start-footer">
      <span><i class="status-dot" :class="{ online: ready }" />{{ ready ? (backgroundHint ? `系统就绪 · ${backgroundHint}` : '系统就绪') : '正在加载基础数据' }}</span>
      <span>WGS84 · CESIUM 3D · LOCAL SAVE</span>
    </footer>
  </main>
</template>
