import {init,use} from 'echarts/core';
import {BarChart} from 'echarts/charts';
import {GraphicComponent,GridComponent} from 'echarts/components';
import {CanvasRenderer} from 'echarts/renderers';

use([BarChart,GraphicComponent,GridComponent,CanvasRenderer]);
export {init};
