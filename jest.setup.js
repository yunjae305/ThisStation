/* eslint-env jest */
// 테스트에서는 실제 네트워크를 쓰지 않는다.
global.fetch = jest.fn(() => Promise.reject(new Error('네트워크 호출은 테스트에서 모의해야 합니다.')));
