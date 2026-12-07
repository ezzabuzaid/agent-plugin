import { type Format, holds, zipMagic } from './format.ts';

const names = ['.pt', '.pth', '.ckpt', '.bin'];
/** A legacy torch.save file starts with the pickle PROTO opcode and protocol 2 to 5. */
const pickleProtocols = [2, 3, 4, 5];

export const pytorch: Format = {
  name: 'pytorch',
  extensions: ['.pt', '.pth', '.ckpt'],
  sniff: (head, name) =>
    names.some((extension) => name.endsWith(extension)) &&
    (holds(head, 0, zipMagic) ||
      pickleProtocols.some((protocol) => holds(head, 0, [0x80, protocol]))),
};
