// "Данни: Библиоман" with a link to the edition, on every book that came from Biblioman: their one condition for
// using their data (e-mail of 20 Dec 2026, docs/DECISIONS.md "Biblioman").
import { Linking, Pressable, Text } from 'react-native';

import { useT } from '@/i18n';
import { useTheme } from '@/theme';

/** The edition's page on Biblioman, from its Biblioman id ("24660") or a stored source_id ("24660#bg"). */
export function bibliomanLink(id: string): string | null {
  const m = /^([0-9]{1,10})(?:#bg)?$/.exec(id);
  return m ? `https://biblioman.chitanka.info/books/${m[1]}` : null;
}

export function BibliomanCredit({ id }: { id: string }) {
  const t = useT();
  const { c, fonts } = useTheme();
  const link = bibliomanLink(id);
  if (!link) return null;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={t('biblioman.creditLabel')}
      onPress={() => void Linking.openURL(link)}
      style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}
    >
      <Text style={{ fontFamily: fonts.body, fontSize: 13, color: c.inkSoft, textDecorationLine: 'underline' }}>{t('biblioman.credit')}</Text>
    </Pressable>
  );
}
