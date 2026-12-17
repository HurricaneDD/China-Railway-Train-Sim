import { createApp } from 'vue';
import App from './App.vue';
// 主题令牌必须先于界面规则加载，否则浅色主题会先渲染成深色。
import './theme.css';
import './style.css';

createApp(App).mount('#app');
