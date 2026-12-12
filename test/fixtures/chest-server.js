// Chỉ dùng trong test: cố định 3 ô rương để kiểm tra đủ luồng mà không chờ may rủi.
require('../../chests').chestChoices = () => ['double', 'bonus', 'attack'];
Math.random = () => 0;
require('../../server');
