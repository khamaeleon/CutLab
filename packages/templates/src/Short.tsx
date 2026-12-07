import React, { useEffect, useState } from 'react';
import { continueRender, delayRender } from 'remotion';
import 'pretendard/dist/web/static/pretendard.css';
import '@fontsource/black-han-sans';
import { MessageLayout } from './layouts/MessageLayout';
import { RecapLayout } from './layouts/RecapLayout';
import type { ShortProps } from './types';

export const Short: React.FC<ShortProps> = (props) => {
  const [handle] = useState(() => delayRender('fonts'));
  useEffect(() => {
    Promise.all([
      document.fonts.load('400 92px "Black Han Sans"', '가나다'),
      document.fonts.load('800 64px "Pretendard"', '가나다'),
    ])
      .catch(() => undefined)
      .finally(() => continueRender(handle));
  }, [handle]);
  return props.timeline.format === 'story-recap' ? <RecapLayout {...props} /> : <MessageLayout {...props} />;
};
