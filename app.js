const express = require('express')
const {open} = require('sqlite')
const sqlite3 = require('sqlite3')
const path = require('path')
const bcrypt = require('bcrypt')
const jwt = require('jsonwebtoken')
const cors = require('cors')

const app = express()
app.use(express.json())
app.use(cors())

// Root Route
app.get("/", (req, res) => {
  res.send("Twitter Backend API is running successfully 🚀");
});

const dbPath = path.join(__dirname, 'twitterClone.db')
let db = null

const initializeDbAndServer = async () => {
  try {
    db = await open({
      filename: dbPath,
      driver: sqlite3.Database,
    })
    app.listen(3000, () => {
      console.log(`Server Running at http://localhost:3000/`)
    })
  } catch (error) {
    console.log(`DB Error: ${error.message}`)
    process.exit(1)
  }
}
initializeDbAndServer()

// REGISTER API
app.post('/register/', async (request, response) => {
  try {
    const {username, password, name, gender} = request.body

    const userCheckQuery = `
      SELECT * FROM user WHERE username = '${username}';`

    const dbUser = await db.get(userCheckQuery)

    if (dbUser !== undefined) {
      return response.status(400).send('User already exists')
    }

    if (password.length < 6) {
      return response.status(400).send('Password is too short')
    }

    const hashPassword = await bcrypt.hash(password, 10)

    const registerUserQuery = `
      INSERT INTO user (username, password, name, gender)
      VALUES ('${username}', '${hashPassword}', '${name}', '${gender}');`

    await db.run(registerUserQuery)

    response.status(201).send('User created successfully')
  } catch (error) {
    console.log(error)
    response.status(500).send("Internal Server Error")
  }
})

// AUTH MIDDLEWARE
const authenticateToken = (request, response, next) => {
  let jwtToken
  const authHeader = request.headers['authorization']

  if (authHeader !== undefined) {
    jwtToken = authHeader.split(' ')[1]
  }

  if (jwtToken === undefined) {
    response.status(401).send('Invalid JWT Token')
  } else {
    jwt.verify(jwtToken, 'SECRET_KEY', async (error, payLoad) => {
      if (error) {
        response.status(401).send('Invalid JWT Token')
      } else {
        request.headers.username = payLoad.username
        next()
      }
    })
  }
}

// LOGIN API
app.post('/login/', async (request, response) => {
  try {
    const {username, password} = request.body

    const userCheckQuery = `
      SELECT * FROM user WHERE username = '${username}';`

    const dbUser = await db.get(userCheckQuery)

    if (dbUser === undefined) {
      return response.status(400).send('Invalid user')
    }

    const isPasswordMatches = await bcrypt.compare(password, dbUser.password)

    if (!isPasswordMatches) {
      return response.status(400).send('Invalid password')
    }

    const payLoad = {username}
    const jwtToken = jwt.sign(payLoad, 'SECRET_KEY')

    response.send({jwtToken})
  } catch (error) {
    console.log(error)
    response.status(500).send("Internal Server Error")
  }
})

// FOLLOW CHECK MIDDLEWARE
const isUserFollowing = async (request, response, next) => {
  try {
    const {tweetId} = request.params
    const {username} = request.headers

    const dbUser = await db.get(`SELECT * FROM user WHERE username='${username}';`)
    const userId = dbUser.user_id

    const followingData = await db.all(`
      SELECT following_user_id FROM follower WHERE follower_user_id=${userId};
    `)

    const tweetData = await db.get(`
      SELECT * FROM tweet WHERE tweet_id=${tweetId};
    `)

    const tweetUserID = tweetData.user_id

    let isFollowing = false
    followingData.forEach(each => {
      if (each.following_user_id === tweetUserID) {
        isFollowing = true
      }
    })

    if (isFollowing) {
      next()
    } else {
      response.status(401).send('Invalid Request')
    }
  } catch (error) {
    console.log(error)
    response.status(500).send("Internal Server Error")
  }
}

// USER FEED
app.get('/user/tweets/feed/', authenticateToken, async (request, response) => {
  try {
    const {username} = request.headers
    const dbUser = await db.get(`SELECT * FROM user WHERE username='${username}';`)
    const userId = dbUser.user_id

    const data = await db.all(`
      SELECT username, tweet, date_time AS dateTime
      FROM follower
      INNER JOIN tweet ON follower.following_user_id=tweet.user_id
      NATURAL JOIN user
      WHERE follower.follower_user_id=${userId}
      ORDER BY dateTime DESC LIMIT 4;
    `)

    response.send(data)
  } catch (error) {
    console.log(error)
    response.status(500).send("Internal Server Error")
  }
})

// FOLLOWING LIST
app.get('/user/following/', authenticateToken, async (request, response) => {
  try {
    const {username} = request.headers
    const dbUser = await db.get(`SELECT * FROM user WHERE username='${username}';`)
    const userId = dbUser.user_id

    const data = await db.all(`
      SELECT name FROM follower
      INNER JOIN user ON follower.following_user_id=user.user_id
      WHERE follower_user_id=${userId};
    `)

    response.send(data)
  } catch (error) {
    console.log(error)
    response.status(500).send("Internal Server Error")
  }
})

// FOLLOWERS LIST
app.get('/user/followers/', authenticateToken, async (request, response) => {
  try {
    const {username} = request.headers
    const dbUser = await db.get(`SELECT * FROM user WHERE username='${username}';`)
    const userId = dbUser.user_id

    const data = await db.all(`
      SELECT name FROM follower
      INNER JOIN user ON follower.follower_user_id=user.user_id
      WHERE following_user_id=${userId};
    `)

    response.send(data)
  } catch (error) {
    console.log(error)
    response.status(500).send("Internal Server Error")
  }
})

// POST TWEET
app.post('/user/tweets/', authenticateToken, async (request, response) => {
  try {
    const {tweet} = request.body
    const {username} = request.headers

    const dbUser = await db.get(`SELECT * FROM user WHERE username='${username}';`)
    const userId = dbUser.user_id

    await db.run(`
      INSERT INTO tweet (tweet, user_id)
      VALUES ('${tweet}', ${userId});
    `)

    response.status(201).send('Created a Tweet')
  } catch (error) {
    console.log(error)
    response.status(500).send("Internal Server Error")
  }
})

// DELETE TWEET
app.delete('/tweets/:tweetId/', authenticateToken, async (request, response) => {
  try {
    const {tweetId} = request.params
    const {username} = request.headers

    const dbUser = await db.get(`SELECT * FROM user WHERE username='${username}';`)
    const userId = dbUser.user_id

    const tweet = await db.get(`
      SELECT * FROM tweet WHERE tweet_id=${tweetId} AND user_id=${userId};
    `)

    if (!tweet) {
      return response.status(401).send('Invalid Request')
    }

    await db.run(`DELETE FROM tweet WHERE tweet_id=${tweetId};`)
    response.send('Tweet Removed')
  } catch (error) {
    console.log(error)
    response.status(500).send("Internal Server Error")
  }
})

module.exports = app