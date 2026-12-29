import { createApp } from 'vue';
import App from './App.vue';
import { installDiagnosticCapture } from './core/diagnostics';
// 主题令牌必须先于界面规则加载，否则浅色主题会先渲染成深色。
import './theme.css';
import './style.css';

installDiagnosticCapture();
createApp(App).mount('#app');
