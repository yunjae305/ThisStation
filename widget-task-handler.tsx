/**
 * 안드로이드 위젯 전용 진입점.
 * react-native-android-widget 의 config plugin 이 이 파일을 등록한다.
 */
import { registerWidgetTaskHandler } from 'react-native-android-widget';
import { widgetTaskHandler } from './src/widget/androidHandler';

registerWidgetTaskHandler(widgetTaskHandler);
