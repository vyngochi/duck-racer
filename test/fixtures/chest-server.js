// Chỉ dùng trong test: cố định rương để thử đủ luồng mà không chờ may rủi.
let draws = 0;
require('../../chests').chestChoices = () => [++draws === 4 ? 'half' : 'double', 'bonus', 'attack'];
Math.random = () => 0;
require('../../server');
