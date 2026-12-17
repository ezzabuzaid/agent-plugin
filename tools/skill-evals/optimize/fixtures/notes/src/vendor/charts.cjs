// Stands for a large dependency: about 250 ms to load.
const end = Date.now() + 250;
while (Date.now() < end);
module.exports = { render: () => 'report' };
