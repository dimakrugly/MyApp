/**
 * Sample React Native App
 * https://github.com/facebook/react-native
 *
 * @format
 */

import { use, useEffect, useState } from 'react';
import {
  StatusBar,
  StyleSheet,
  useColorScheme,
  View,
  Pressable,
  Text
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

function App() {
  const isDarkMode = useColorScheme() === 'dark';

  return (
    <SafeAreaProvider>
      <StatusBar barStyle={isDarkMode ? 'light-content' : 'dark-content'} />
      <AppContent />
    </SafeAreaProvider>
  );
}

function AppContent() {
  
  const [isContentVisible, setIsContentVisible] = useState(false);
  const [count, setCount] = useState(0);
  
  const onButtonPress = () => {
    setIsContentVisible(prev => !prev);
    setCount(prev => prev + 1);
  };



  if (count > 12) {
    return (
      <View style={styles.container}>
       <View style={styles.content} >
          <Text style={styles.contentText}> ОХ ТИ БЛЯТЬ УЄБАН ЦЕ ПІЗДА </Text>
       </View>
      </View>
      )}

  return (
    <View style={styles.container}>
      {isContentVisible ? (
        <Pressable style={styles.content} onPress={onButtonPress}>
          <Text style={styles.contentText}>PRESS ME AGAIN!</Text>
        </Pressable>
      ) : (
      <View style={styles.main}>
        <Pressable 
          style={{'borderWidth': 1, 'borderColor': 'green', 'padding': 10}}
          onPress={onButtonPress}
        >
          <Text style={styles.buttonText}>{count === 0 ? "Press me" : "Press me again"}</Text>
        </Pressable>
      </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  main: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonText: {
    fontSize: 52,
    fontWeight: 'bold',
    color: 'red',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  contentText: {
    fontSize: 52,
    fontWeight: 'bold',
    color: 'blue',
  },
});

export default App;
